import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Cell,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Row,
  Select,
  Table,
  Text,
  useTable,
  type ColumnConfig,
} from '@backstage/ui';
import styles from './SampleDataPanel.module.css';

// Mirrors the `yarn samples status --json` contract (dev-host/start/samples/model.mjs).
type SampleAction = 'import' | 'link' | 'register';
type HubState =
  | 'missing'
  | 'not-started'
  | 'running'
  | 'discovered'
  | 'analyzed'
  | 'failed';
type Sample = {
  key: string;
  title: string;
  path: string;
  entityRef: string;
  inCatalog: boolean;
  connected: boolean;
  connectedHubId: number | null;
  expect: 'discovered' | 'analyzed' | 'failed' | null;
  ready: boolean;
  hub: { id?: number; state: HubState; taskId?: number; error?: string };
  candidates: Array<{ id: number; name: string }>;
  actions: SampleAction[];
  visibleTo: string[];
  problem?: string;
};
type SamplesStatus = {
  hubOrigin: string | null;
  hubError?: string;
  scenario: string | null;
  samples: Sample[];
};
type Job = {
  id: number;
  command: string;
  startedAt: string;
  finishedAt?: string;
  exitCode?: number;
  log: string[];
  result?: { error?: string };
};
type SampleRow = Sample & { id: string; name: string };

const PATH_LABELS: Record<string, string> = {
  'startup-import': 'Imported from Hub at startup',
  'startup-link': 'Defined in catalog, linked at startup',
  'hub-import': 'In Hub only: import to catalog',
  'catalog-link': 'In catalog only: link to Hub application',
  'catalog-register': 'In catalog only: add to Hub',
};
const PATHS = Object.keys(PATH_LABELS);
const APPLICATION_ID = 'konveyor.io/application-id';
const POLL_MS = 3_000;
const CATALOG_TIMEOUT_MS = 60_000;

function hubText(sample: Sample): string {
  const { hub } = sample;
  const states: Record<HubState, string> = {
    missing: 'Not in Hub',
    'not-started': 'No tasks',
    running: `Task running (#${hub.taskId})`,
    discovered: 'Discovered',
    analyzed: 'Analyzed',
    failed: hub.error ? `Failed: ${hub.error}` : 'Failed',
  };
  return [
    states[hub.state],
    hub.id !== undefined ? `Hub #${hub.id}` : '',
    sample.ready ? '' : `expected ${sample.expect}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** `user:default/dev-chen` reads as "Chen". */
function viewerName(ref: string): string {
  if (!ref.includes('/')) return ref;
  const last = ref.split('/')[1].split('-').pop() ?? ref;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

/**
 * Development only: shows every sample's Hub and catalog stage and runs
 * `yarn samples` through the dev-samples backend plugin.
 */
export function SampleDataPanel() {
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  const catalogApi = useApi(catalogApiRef);
  const [status, setStatus] = useState<SamplesStatus>();
  const [job, setJob] = useState<Job | null>(null);
  const [commandError, setCommandError] = useState<string>();
  const [refreshError, setRefreshError] = useState<string>();
  const [inFlight, setInFlight] = useState(false);
  // Sample name -> its catalog application ID ('' when the entity has none).
  const [catalog, setCatalog] = useState<Map<string, string>>();
  const [pendingSince, setPendingSince] = useState<number | null>(null);
  const [catalogStale, setCatalogStale] = useState(false);
  const refreshGenRef = useRef(0);
  const [linking, setLinking] = useState<SampleRow>();
  const [linkChoice, setLinkChoice] = useState<string>();
  const [resetOpen, setResetOpen] = useState(false);

  const request = useCallback(
    async (path: string, init?: RequestInit) => {
      const base = await discoveryApi.getBaseUrl('dev-samples');
      const response = await fetch(`${base}${path}`, init);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          body?.error?.message ??
            `${response.status} ${response.statusText}`.trim(),
        );
      }
      return body;
    },
    [discoveryApi, fetch],
  );

  const refresh = useCallback(async () => {
    const gen = ++refreshGenRef.current;
    try {
      const body = await request('/status');
      if (gen !== refreshGenRef.current) return;
      const next: SamplesStatus = body.status;
      setStatus(next);
      setJob(body.job);
      const names = next.samples.map(sample => sample.entityRef.split('/')[1]);
      const { items } = await catalogApi.getEntities({
        filter: { kind: 'Component', 'metadata.name': names },
        fields: ['metadata.name', 'metadata.annotations'],
      });
      if (gen !== refreshGenRef.current) return;
      setCatalog(
        new Map(
          items.map(entity => [
            entity.metadata.name,
            entity.metadata.annotations?.[APPLICATION_ID] ?? '',
          ]),
        ),
      );
      setRefreshError(undefined);
    } catch (failure) {
      if (gen !== refreshGenRef.current) return;
      setRefreshError(
        failure instanceof Error ? failure.message : String(failure),
      );
    }
  }, [request, catalogApi]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const samplesScenario = status?.scenario === 'samples';
  const rows = useMemo<SampleRow[]>(
    () =>
      (status?.samples ?? [])
        .map(sample => ({
          ...sample,
          id: sample.key,
          name: sample.entityRef.split('/')[1],
        }))
        .sort((a, b) => PATHS.indexOf(a.path) - PATHS.indexOf(b.path)),
    [status],
  );

  /** The catalog has not yet caught up with the generated catalog file. */
  const isPending = useCallback(
    (row: SampleRow) => {
      if (!samplesScenario || !catalog) return false;
      const applicationId = catalog.get(row.name);
      if (!row.inCatalog) return applicationId !== undefined;
      return (
        applicationId !== (row.connected ? String(row.connectedHubId) : '')
      );
    },
    [samplesScenario, catalog],
  );
  const anyPending = rows.some(isPending);
  const jobRunning = job !== null && job.finishedAt === undefined;

  useEffect(() => {
    if (!anyPending) {
      setPendingSince(null);
      setCatalogStale(false);
      return undefined;
    }
    if (pendingSince === null) {
      setPendingSince(Date.now());
      return undefined;
    }
    const remaining = CATALOG_TIMEOUT_MS - (Date.now() - pendingSince);
    if (remaining <= 0) {
      setCatalogStale(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setCatalogStale(true), remaining);
    return () => window.clearTimeout(timer);
  }, [anyPending, pendingSince, catalog]);

  const polling = jobRunning || (anyPending && !catalogStale);
  useEffect(() => {
    if (!polling) return undefined;
    let cancelled = false;
    let timer: number | undefined;
    const schedule = () => {
      timer = window.setTimeout(async () => {
        await refresh();
        if (!cancelled) schedule();
      }, POLL_MS);
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [polling, refresh]);

  const run = useCallback(
    async (path: string, body?: unknown) => {
      refreshGenRef.current += 1;
      setInFlight(true);
      setCommandError(undefined);
      try {
        const result = await request(path, {
          method: 'POST',
          ...(body === undefined
            ? {}
            : {
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              }),
        });
        if (result.job) setJob(result.job);
        setPendingSince(Date.now());
        setCatalogStale(false);
      } catch (failure) {
        setCommandError(
          failure instanceof Error ? failure.message : String(failure),
        );
      } finally {
        setInFlight(false);
        await refresh();
      }
    },
    [request, refresh],
  );

  const disabled = inFlight || jobRunning || !samplesScenario;

  const columns = useMemo<ColumnConfig<SampleRow>[]>(
    () => [
      {
        id: 'application',
        label: 'Application',
        width: '1.4fr',
        minWidth: 180,
        isRowHeader: true,
        cell: row => (
          <Cell>
            <Flex direction="column" gap="1">
              {row.inCatalog ? (
                <Link href={`/catalog/default/component/${row.name}`}>
                  {row.title}
                </Link>
              ) : (
                <Text as="span">{row.title}</Text>
              )}
              {row.problem && (
                <Text as="span" variant="body-small" color="warning">
                  {row.problem}
                </Text>
              )}
            </Flex>
          </Cell>
        ),
      },
      {
        id: 'hub',
        label: 'Hub',
        width: '1.6fr',
        minWidth: 180,
        cell: row => (
          <Cell>
            <Text
              as="span"
              variant="body-small"
              color={row.ready ? undefined : 'warning'}
            >
              {hubText(row)}
            </Text>
          </Cell>
        ),
      },
      {
        id: 'catalog',
        label: 'Catalog',
        width: '1.2fr',
        minWidth: 160,
        cell: row => (
          <Cell>
            <Flex direction="column" gap="1">
              <Text as="span" variant="body-small">
                {row.connected && `Connected (Hub #${row.connectedHubId})`}
                {!row.connected &&
                  (row.inCatalog ? 'Not connected' : 'Not in catalog')}
              </Text>
              {isPending(row) && (
                <Text as="span" variant="body-small" color="secondary">
                  {catalogStale
                    ? 'Catalog has not picked up the change; check the backend log'
                    : 'Catalog updating…'}
                </Text>
              )}
            </Flex>
          </Cell>
        ),
      },
      {
        id: 'visibleTo',
        label: 'Visible to',
        width: 120,
        minWidth: 110,
        cell: row => (
          <Cell>
            <Text as="span" variant="body-small">
              {row.visibleTo.map(viewerName).join(', ')}
            </Text>
          </Cell>
        ),
      },
      {
        id: 'actions',
        label: 'Actions',
        width: 200,
        minWidth: 180,
        cell: row => (
          <Cell>
            <Flex gap="2" align="center">
              {row.actions.includes('import') && (
                <Button
                  size="small"
                  variant="secondary"
                  isDisabled={disabled}
                  onPress={() => run(`/samples/${row.key}/import`)}
                >
                  Import
                </Button>
              )}
              {row.actions.includes('link') && (
                <Button
                  size="small"
                  variant="secondary"
                  isDisabled={disabled}
                  onPress={() => {
                    setLinkChoice(String(row.candidates[0]?.id ?? ''));
                    setLinking(row);
                  }}
                >
                  Link…
                </Button>
              )}
              {row.actions.includes('register') && (
                <Button
                  size="small"
                  variant="secondary"
                  isDisabled={disabled}
                  onPress={() => run(`/samples/${row.key}/register`)}
                >
                  Add to Hub
                </Button>
              )}
            </Flex>
          </Cell>
        ),
      },
    ],
    [disabled, isPending, catalogStale, run],
  );

  const { tableProps } = useTable({
    mode: 'complete',
    data: rows,
    paginationOptions: { type: 'none' },
  });

  const lastLog = job?.log.slice(-5) ?? [];

  return (
    <Flex direction="column" gap="3" className={styles.panel}>
      <div className={styles.header}>
        <div className={styles.hub}>
          {!status && <Text as="span">Loading Hub status…</Text>}
          {status?.hubOrigin && <Text as="span">Hub: {status.hubOrigin}</Text>}
          {status && !status.hubOrigin && (
            <>
              <Text as="span">Hub not configured</Text>
              {status.hubError && (
                <Text as="span" variant="body-small" color="secondary">
                  {status.hubError}
                </Text>
              )}
            </>
          )}
        </div>
        <Flex gap="2" align="center">
          <Button
            size="small"
            variant="tertiary"
            isDisabled={inFlight}
            onPress={() => {
              setCommandError(undefined);
              setRefreshError(undefined);
              refresh();
            }}
          >
            Refresh
          </Button>
          <Button
            size="small"
            variant="secondary"
            isDisabled={disabled}
            onPress={() => run('/push')}
          >
            Push samples to Hub
          </Button>
          <Button
            size="small"
            variant="secondary"
            isDisabled={disabled}
            onPress={() => setResetOpen(true)}
          >
            Restore initial samples
          </Button>
        </Flex>
      </div>

      {status && !samplesScenario && (
        <Alert
          status="info"
          title="Sample actions need the samples scenario: yarn start --scenario samples"
        />
      )}

      {job && (
        <div className={styles.job} role="status">
          <Text as="span" variant="body-small" weight="bold">
            {jobRunning && job.command === 'push' && 'Pushing samples…'}
            {jobRunning && job.command !== 'push' && `Running ${job.command}…`}
            {!jobRunning &&
              `${job.command === 'push' ? 'Push' : job.command} ${
                job.exitCode === 0 ? 'finished' : 'failed'
              }`}
          </Text>
          {!jobRunning &&
            job.exitCode !== 0 &&
            typeof job.result?.error === 'string' &&
            job.result.error && (
              <Text as="p" variant="body-small" color="danger">
                {job.result.error}
              </Text>
            )}
          <pre className={styles.log}>
            {(jobRunning ? lastLog : lastLog.slice(-1)).join('\n')}
          </pre>
        </div>
      )}

      {commandError && <Alert status="danger" title={commandError} />}
      {refreshError && <Alert status="danger" title={refreshError} />}

      <Table
        {...tableProps}
        columnConfig={columns}
        rowConfig={({ item }) => {
          const index = rows.indexOf(item);
          const firstOfPath = index === 0 || rows[index - 1].path !== item.path;
          return (
            <Fragment key={item.id}>
              {firstOfPath && (
                <Row id={`${item.path}-heading`}>
                  <Cell colSpan={columns.length} className={styles.group}>
                    <Text as="span" variant="body-small" weight="bold">
                      {PATH_LABELS[item.path] ?? item.path}
                    </Text>
                  </Cell>
                </Row>
              )}
              <Row id={item.id} columns={columns}>
                {column => column.cell(item)}
              </Row>
            </Fragment>
          );
        }}
        emptyState={
          <Text as="p" color="secondary">
            {status ? 'No samples' : 'Loading samples…'}
          </Text>
        }
      />

      <Dialog
        isOpen={linking !== undefined}
        onOpenChange={open => {
          if (!open) setLinking(undefined);
        }}
        width="min(32rem, calc(100% - 1.5rem))"
      >
        <DialogHeader>
          <Text as="span" variant="title-x-small">
            Link {linking?.title} to a Hub application
          </Text>
        </DialogHeader>
        <DialogBody className={styles.dialogBody}>
          <Select
            label="Hub application"
            description="Hub applications with the same repository, branch, and path"
            selectionMode="single"
            options={(linking?.candidates ?? []).map(candidate => ({
              id: String(candidate.id),
              label: `#${candidate.id} ${candidate.name}`,
            }))}
            value={linkChoice ?? null}
            onChange={key => setLinkChoice(key ? String(key) : undefined)}
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="tertiary" onPress={() => setLinking(undefined)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isDisabled={!linkChoice || disabled}
            onPress={() => {
              const row = linking;
              setLinking(undefined);
              if (row && linkChoice) {
                run(`/samples/${row.key}/link`, { hubId: Number(linkChoice) });
              }
            }}
          >
            Link
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={resetOpen}
        onOpenChange={setResetOpen}
        width="min(32rem, calc(100% - 1.5rem))"
      >
        <DialogHeader>
          <Text as="span" variant="title-x-small">
            Restore initial samples?
          </Text>
        </DialogHeader>
        <DialogBody className={styles.dialogBody}>
          <ul className={styles.resetList}>
            <li>Imported and linked samples return to their initial stage.</li>
            <li>Hub applications added from this panel are deleted.</li>
            <li>
              Applications pushed to Hub, analysis profiles, and archetypes are
              kept.
            </li>
          </ul>
        </DialogBody>
        <DialogFooter>
          <Button variant="tertiary" onPress={() => setResetOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isDisabled={disabled}
            onPress={() => {
              setResetOpen(false);
              run('/reset');
            }}
          >
            Restore
          </Button>
        </DialogFooter>
      </Dialog>
    </Flex>
  );
}
