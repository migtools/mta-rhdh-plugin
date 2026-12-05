import { readFile } from 'node:fs/promises';
import {
  getJson,
  hubOrigin,
  listApplicationTasks,
  listApplications,
} from '../hub.mjs';
import { classify, isAnalysisTask, isDiscoveryTask } from './hubState.mjs';
import { loadSamples } from './manifest.mjs';
import { readState } from './state.mjs';

const lastScenarioFile = new URL(
  '../../.generated/last-scenario',
  import.meta.url,
);

export const sameRepository = (a = {}, b = {}) =>
  (a.url ?? '') === (b.url ?? '') &&
  (a.branch ?? '') === (b.branch ?? '') &&
  (a.path ?? '') === (b.path ?? '');

const STARTUP_PATHS = ['startup-import', 'startup-link'];
const CATALOG_PATHS = ['catalog-link', 'catalog-register'];
const CATALOG_DEFINED = ['startup-link', ...CATALOG_PATHS];

async function readScenario() {
  try {
    return (await readFile(lastScenarioFile, 'utf8')).trim() || null;
  } catch {
    return null;
  }
}

/**
 * Hub state of one application, with the failure reason of a failed task.
 * Hub cancels the rest of a discovery pipeline when one task fails, so the
 * reason comes from the latest task that failed, not from a canceled one. Its
 * last error is the specific one; the first is a generic addon exit.
 */
export async function hubApplicationState(origin, id) {
  const tasks = await listApplicationTasks(origin, id);
  const summary = classify(tasks);
  if (summary.state === 'failed') {
    const failed = tasks
      .filter(
        task =>
          task.state === 'Failed' &&
          (isDiscoveryTask(task) || isAnalysisTask(task)),
      )
      .reduce((latest, task) => (latest?.id > task.id ? latest : task), null);
    const task = await getJson(
      origin,
      `/tasks/${failed?.id ?? summary.taskId}`,
    );
    const error = task.errors?.at(-1)?.description?.trim();
    if (error) summary.error = error;
  }
  return summary;
}

function describe(sample, origin, apps, state) {
  const sameName = apps.filter(app => app.name === sample.hub.name);
  const preloadMatch = sameName.find(app =>
    sameRepository(app.repository, sample.hub.repository),
  );
  const mismatch = sameName.find(app => app !== preloadMatch);
  let problem =
    !preloadMatch && mismatch
      ? `Hub application "${sample.hub.name}" (id ${mismatch.id}) has a different repository; refusing to use it.`
      : undefined;
  const candidates = apps
    .filter(app => sameRepository(app.repository, sample.hub.repository))
    .map(({ id, name }) => ({ id, name }));

  const entry = state[sample.key];
  const startup = STARTUP_PATHS.includes(sample.path);
  const overridden = entry?.connected !== undefined;
  let connected = overridden ? entry.connected : startup;
  let connectedHubId = null;
  if (connected) {
    connectedHubId =
      startup && !overridden ? preloadMatch?.id ?? null : entry?.hubId ?? null;
    if (!apps.some(app => app.id === connectedHubId)) {
      if (origin && !problem) {
        problem =
          startup && !overridden
            ? `Hub application "${sample.hub.name}" not found in Hub; run yarn samples push`
            : `Hub application ${connectedHubId} not found; run yarn samples push`;
      }
      connected = false;
      connectedHubId = null;
    }
  }
  // Every action needs Hub; without one the samples are read-only.
  const actions = [];
  if (sample.path === 'hub-import' && !connected && preloadMatch) {
    actions.push('import');
  }
  if (origin && CATALOG_PATHS.includes(sample.path) && !connected) {
    if (candidates.length) actions.push('link');
    if (!sameName.length) actions.push('register');
  }

  return {
    key: sample.key,
    title: sample.hub.name,
    path: sample.path,
    entityRef: `component:default/${sample.name}`,
    inCatalog: CATALOG_DEFINED.includes(sample.path) || connected,
    connected,
    connectedHubId,
    expect: sample.expect,
    hubId: connectedHubId ?? preloadMatch?.id,
    candidates,
    actions,
    visibleTo: [
      'Architects',
      ...(sample.assignedDeveloper ? [sample.assignedDeveloper] : []),
    ],
    ...(problem ? { problem } : {}),
  };
}

/**
 * The single view of every sample shared by the CLI, the Sample data panel,
 * and catalog generation. Returns the JSON `status` plus the manifest samples
 * and Hub applications it was computed from.
 */
export async function loadModel({ offline = false } = {}) {
  const { samples } = await loadSamples();
  let origin = null;
  let hubError;
  let apps = [];
  let state = {};
  if (!offline) {
    try {
      origin = hubOrigin();
      apps = await listApplications(origin);
      state = await readState(origin.origin);
    } catch (error) {
      hubError = error.message;
      origin = null;
      apps = [];
    }
  }

  const described = await Promise.all(
    samples.map(async sample => {
      const { hubId, ...item } = describe(sample, origin, apps, state);
      const hub =
        hubId !== undefined
          ? { id: hubId, ...(await hubApplicationState(origin, hubId)) }
          : { state: 'missing' };
      return {
        ...item,
        ready: item.expect === null || hub.state === item.expect,
        hub,
      };
    }),
  );

  const status = {
    hubOrigin: origin?.origin ?? null,
    ...(hubError ? { hubError } : {}),
    scenario: await readScenario(),
    samples: described,
  };
  return { status, samples, apps, origin, state };
}

export async function buildStatus(options) {
  return (await loadModel(options)).status;
}
