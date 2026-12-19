import { setTimeout as sleep } from 'node:timers/promises';
import { writeCatalog } from '../catalog.mjs';
import {
  createApplication,
  deleteResource,
  getJson,
  hubOrigin,
  listApplicationTasks,
  listApplications,
  postJson,
  submitCreatedTask,
  submitTask,
} from '../hub.mjs';
import { sampleComponents } from './components.mjs';
import { UsageError } from './errors.mjs';
import { classify, isAnalysisTask, isDiscoveryTask } from './hubState.mjs';
import { loadSamples, PATH_LABELS } from './manifest.mjs';
import { hubApplicationState, loadModel, sameRepository } from './model.mjs';
import { readState, withLock, writeState } from './state.mjs';

export { UsageError };

const POLL_MS = 5_000;
const DISCOVERY_TIMEOUT_MS = 15 * 60_000;
const ANALYSIS_TIMEOUT_MS = 30 * 60_000;
// Hub queues discovery when it creates an application; give it time to appear.
const AUTO_DISCOVERY_GRACE_MS = 15_000;

/** Progress goes to stderr so `--json` keeps stdout to one document. */
const log = message => console.error(message);

async function regenerateCatalog() {
  const model = await loadModel();
  if (model.status.scenario !== 'samples') {
    log(
      `Catalog not regenerated: active scenario is ${
        model.status.scenario ?? 'none'
      }; run yarn start --scenario samples.`,
    );
    return;
  }
  if (model.status.hubError) throw new Error(model.status.hubError);
  const components = sampleComponents(model);
  const path = await writeCatalog(components);
  log(`Wrote ${components.length} Components to ${path}`);
}

/** The status model of a Hub-backed command; fails when Hub is unavailable. */
async function hubModel() {
  const model = await loadModel();
  if (model.status.hubError) throw new Error(model.status.hubError);
  return model;
}

function findSample(model, key) {
  const item = model.status.samples.find(sample => sample.key === key);
  if (!item) {
    throw new UsageError(
      `Unknown sample "${key}". Choose one of: ${model.status.samples
        .map(sample => sample.key)
        .join(', ')}.`,
    );
  }
  return { item, sample: model.samples.find(sample => sample.key === key) };
}

function requireAction(item, action) {
  if (item.actions.includes(action)) return;
  let reason;
  if (item.connected) {
    reason = `it is already connected to Hub application ${item.connectedHubId}`;
  } else if (action === 'import' && item.path !== 'hub-import') {
    reason = `only hub-import samples can be imported (path is ${item.path})`;
  } else if (
    action !== 'import' &&
    !['catalog-link', 'catalog-register'].includes(item.path)
  ) {
    reason = `only catalog-link and catalog-register samples can be ${
      action === 'link' ? 'linked' : 'registered'
    } (path is ${item.path})`;
  } else if (action === 'register') {
    reason = `Hub already has an application named "${item.title}"`;
  } else {
    reason =
      item.problem ??
      'Hub has no application with the same repository; run yarn samples push';
  }
  throw new UsageError(`Cannot ${action} ${item.key}: ${reason}.`);
}

function byName(items, name, kind, hint) {
  const found = items.find(item => item.name === name);
  if (!found) {
    throw new Error(
      `Hub ${kind} "${name}" not found; rename it in dev-host/data/samples/applications.yaml (see GET /hub/${hint}).`,
    );
  }
  return { id: found.id, name: found.name };
}

/** Creates the manifest's analysis profiles and archetypes unless they exist. */
async function ensureProfiles(origin, manifest) {
  // Resolve every name first, so a missing one creates nothing.
  const targets = await getJson(origin, '/targets');
  const tags = await getJson(origin, '/tags');
  const profileTargets = manifest.analysisProfiles.map(profile =>
    profile.targets.map(name => byName(targets, name, 'target', 'targets')),
  );
  const archetypeCriteria = manifest.archetypes.map(archetype =>
    archetype.criteria.map(({ category, tag }) => {
      const found = tags.find(
        candidate =>
          candidate.name === tag && candidate.category?.name === category,
      );
      if (!found) {
        throw new Error(
          `Hub tag "${category}/${tag}" not found; rename it in dev-host/data/samples/applications.yaml (see GET /hub/tags).`,
        );
      }
      return { id: found.id, name: found.name };
    }),
  );

  const profileIds = new Map();
  const existingProfiles = await getJson(origin, '/analysis/profiles');
  for (const [index, profile] of manifest.analysisProfiles.entries()) {
    let found = existingProfiles.find(item => item.name === profile.name);
    if (found) {
      log(`  exists   analysis profile "${profile.name}" (id ${found.id})`);
    } else {
      found = await postJson(origin, '/analysis/profiles', {
        name: profile.name,
        description: profile.description ?? '',
        mode: profile.mode ?? { withDeps: false },
        scope: profile.scope ?? { withKnownLibs: false },
        rules: {
          targets: profileTargets[index],
          labels: { included: [], excluded: [] },
        },
      });
      log(`  created  analysis profile "${profile.name}" (id ${found.id})`);
    }
    profileIds.set(profile.name, found.id);
  }

  const existingArchetypes = await getJson(origin, '/archetypes');
  for (const [index, archetype] of manifest.archetypes.entries()) {
    const found = existingArchetypes.find(item => item.name === archetype.name);
    if (found) {
      log(`  exists   archetype "${archetype.name}" (id ${found.id})`);
      continue;
    }
    const created = await postJson(origin, '/archetypes', {
      name: archetype.name,
      description: archetype.description ?? '',
      comments: '',
      tags: [],
      criteria: archetypeCriteria[index],
      stakeholders: [],
      stakeholderGroups: [],
      profiles: archetype.profiles.map(profile => ({
        name: profile.name,
        generators: [],
        analysisProfile: { id: profileIds.get(profile.analysisProfile) },
      })),
    });
    log(`  created  archetype "${archetype.name}" (id ${created.id})`);
  }
  return profileIds;
}

/**
 * Drives one preloaded application to a terminal state, starting discovery or
 * the manifest analysis when Hub has not, and never resubmitting after a
 * terminal result.
 */
async function converge(origin, sample, hubId, createdAt, profileIds) {
  let reported;
  let runningTask;
  let runningSince = 0;
  let discoverySubmitted = false;
  let analysisSubmitted = false;
  const submittedCreatedTasks = new Set();
  for (;;) {
    const tasks = await listApplicationTasks(origin, hubId);
    const summary = classify(tasks);
    const label = `${summary.state}${
      summary.taskId ? ` (task ${summary.taskId})` : ''
    }`;
    if (label !== reported) {
      log(`  ${sample.key}: ${label}`);
      reported = label;
    }

    if (summary.state === 'running') {
      const task = tasks.find(candidate => candidate.id === summary.taskId);
      if (task?.state === 'Created' && !submittedCreatedTasks.has(task.id)) {
        if (
          isDiscoveryTask(task) &&
          createdAt &&
          Date.now() - createdAt < AUTO_DISCOVERY_GRACE_MS
        ) {
          await sleep(POLL_MS);
          continue;
        }
        submittedCreatedTasks.add(task.id);
        await submitCreatedTask(origin, task.id);
        log(`  ${sample.key}: submitted existing Created task ${task.id}`);
        continue;
      }
      if (summary.taskId !== runningTask) {
        runningTask = summary.taskId;
        runningSince = Date.now();
      }
      const limit = isDiscoveryTask(task)
        ? DISCOVERY_TIMEOUT_MS
        : ANALYSIS_TIMEOUT_MS;
      if (Date.now() - runningSince > limit) {
        throw new Error(
          `task ${summary.taskId} still running after ${limit / 60_000} min`,
        );
      }
      await sleep(POLL_MS);
      continue;
    }

    if (summary.state === 'not-started') {
      if (createdAt && Date.now() - createdAt < AUTO_DISCOVERY_GRACE_MS) {
        await sleep(POLL_MS);
        continue;
      }
      if (discoverySubmitted) throw new Error('discovery task disappeared');
      discoverySubmitted = true;
      const task = await submitTask(origin, {
        name: `application-${hubId}-language-discovery`,
        kind: 'language-discovery',
        addon: 'language-discovery',
        application: { id: hubId },
        data: { source: 'language-discovery' },
      });
      log(`  ${sample.key}: submitted discovery (task ${task.id})`);
      continue;
    }

    if (
      summary.state === 'discovered' &&
      sample.expect === 'analyzed' &&
      !tasks.some(isAnalysisTask)
    ) {
      if (analysisSubmitted) throw new Error('analysis task disappeared');
      const profileId = profileIds.get(sample.analysisProfile);
      const effective = await getJson(
        origin,
        `/applications/${hubId}/analysis/profiles`,
      );
      if (!effective.some(profile => profile.id === profileId)) {
        const application = await getJson(origin, `/applications/${hubId}`);
        const tags =
          (application.tags ?? []).map(tag => tag.name).join(', ') || 'none';
        throw new Error(
          `profile "${sample.analysisProfile}" is not effective; archetype criteria did not match tags ${tags}`,
        );
      }
      analysisSubmitted = true;
      const task = await submitTask(origin, {
        name: `application-${hubId}-analyzer`,
        kind: 'analyzer',
        addon: 'analyzer',
        application: { id: hubId },
        data: {
          profile: { id: profileId },
          tagger: { enabled: true },
          verbosity: 0,
        },
      });
      log(`  ${sample.key}: submitted analysis (task ${task.id})`);
      continue;
    }

    const { state, error } = await hubApplicationState(origin, hubId);
    return { observed: state, error };
  }
}

function printTable(rows, columns) {
  const widths = columns.map(([header, field]) =>
    Math.max(header.length, ...rows.map(row => String(row[field]).length)),
  );
  const line = values =>
    values.map((value, index) => value.padEnd(widths[index])).join('  ');
  console.log(line(columns.map(([header]) => header)));
  for (const row of rows) {
    console.log(line(columns.map(([, field]) => String(row[field]))));
  }
}

export async function push({ json }) {
  return withLock(async () => {
    const origin = hubOrigin();
    const manifest = await loadSamples();
    log(`Pushing samples to ${origin.origin}/hub`);
    const profileIds = await ensureProfiles(origin, manifest);

    const apps = await listApplications(origin);
    const state = await readState(origin.origin);
    const results = new Map();
    const pending = [];
    for (const sample of manifest.samples.filter(item => item.preload)) {
      const sameName = apps.filter(app => app.name === sample.hub.name);
      const match = sameName.find(app =>
        sameRepository(app.repository, sample.hub.repository),
      );
      if (match) {
        log(`  exists   ${sample.key} (Hub id ${match.id})`);
        pending.push({ sample, hubId: match.id, createdAt: 0 });
      } else if (sameName.length) {
        results.set(sample.key, {
          hubId: sameName[0].id,
          observed: null,
          error: `Hub application "${sample.hub.name}" (id ${sameName[0].id}) has a different repository; refusing to adopt it.`,
        });
        log(`  refusing to adopt ${sample.key}: different repository`);
      } else {
        const created = await createApplication(origin, sample.hub);
        state[sample.key] = {
          ...state[sample.key],
          hubId: created.id,
          createdBy: 'push',
        };
        await writeState(origin.origin, state);
        log(`  created  ${sample.key} (Hub id ${created.id})`);
        pending.push({ sample, hubId: created.id, createdAt: Date.now() });
      }
    }

    const settled = await Promise.allSettled(
      pending.map(({ sample, hubId, createdAt }) =>
        converge(origin, sample, hubId, createdAt, profileIds),
      ),
    );
    settled.forEach((outcome, index) => {
      const { sample, hubId } = pending[index];
      results.set(
        sample.key,
        outcome.status === 'fulfilled'
          ? { hubId, ...outcome.value }
          : { hubId, observed: null, error: outcome.reason.message },
      );
    });

    const samples = manifest.samples
      .filter(sample => sample.preload)
      .map(sample => {
        const result = results.get(sample.key);
        return {
          key: sample.key,
          hubId: result.hubId,
          expect: sample.expect,
          observed: result.observed,
          ready: result.observed === sample.expect,
          error: result.error ?? null,
        };
      });
    const ok = samples.every(sample => sample.ready);
    if (!json) {
      console.log();
      printTable(
        samples.map(sample => ({
          ...sample,
          observed: sample.observed ?? '-',
          ready: sample.ready ? 'yes' : 'NO',
          error: sample.error ?? '',
        })),
        [
          ['Sample', 'key'],
          ['Hub id', 'hubId'],
          ['Expected', 'expect'],
          ['Observed', 'observed'],
          ['Ready', 'ready'],
          ['Error', 'error'],
        ],
      );
    }
    await regenerateCatalog();
    return { ok, samples };
  });
}

function hubText(item) {
  const { hub } = item;
  let text = hub.state;
  if (hub.id !== undefined) text += ` (Hub #${hub.id}`;
  if (hub.taskId !== undefined) text += `, task ${hub.taskId}`;
  if (hub.id !== undefined) text += ')';
  if (hub.error) text += `: ${hub.error}`;
  if (!item.ready) text += ` [expected ${item.expect}]`;
  return text;
}

export async function status({ json }) {
  const { status: result } = await loadModel();
  if (!json) {
    console.log(
      result.hubOrigin
        ? `Hub: ${result.hubOrigin}`
        : `Hub not configured: ${result.hubError}`,
    );
    console.log(`Scenario: ${result.scenario ?? 'none'}`);
    for (const [path, label] of Object.entries(PATH_LABELS)) {
      const items = result.samples.filter(item => item.path === path);
      if (!items.length) continue;
      console.log(`\n${label}`);
      for (const item of items) {
        const catalog = item.connected
          ? `connected to Hub #${item.connectedHubId}`
          : item.inCatalog
          ? 'not connected'
          : 'not in catalog';
        const actions = item.actions.length
          ? `  actions: ${item.actions.join(', ')}`
          : '';
        console.log(`  ${item.key}: ${hubText(item)}; ${catalog}${actions}`);
        if (item.problem) console.log(`    problem: ${item.problem}`);
      }
    }
  }
  return result;
}

async function connect(key, entry) {
  const origin = hubOrigin().origin;
  const state = await readState(origin);
  const previous = state[key];
  const next = { ...entry, connected: true };
  if (
    !next.createdBy &&
    previous?.hubId === entry.hubId &&
    previous.createdBy
  ) {
    next.createdBy = previous.createdBy;
  }
  state[key] = next;
  await writeState(origin, state);
  log(`${key}: connected to Hub application ${entry.hubId}`);
  await regenerateCatalog();
  return { ok: true, key, hubId: entry.hubId };
}

async function completeConnected(item) {
  log(
    `${item.key}: already connected to Hub application ${item.connectedHubId}; regenerating catalog`,
  );
  await regenerateCatalog();
  return { ok: true, key: item.key, hubId: item.connectedHubId };
}

export async function importSample({ key }) {
  return withLock(async () => {
    const { item } = findSample(await hubModel(), key);
    if (
      item.connected &&
      item.path === 'hub-import' &&
      item.connectedHubId !== null
    ) {
      return completeConnected(item);
    }
    requireAction(item, 'import');
    return connect(key, { hubId: item.hub.id });
  });
}

export async function link({ key, hubId }) {
  return withLock(async () => {
    const { item } = findSample(await hubModel(), key);
    if (
      item.connected &&
      ['catalog-link', 'catalog-register'].includes(item.path) &&
      item.connectedHubId !== null &&
      (hubId === undefined || Number(hubId) === item.connectedHubId)
    ) {
      return completeConnected(item);
    }
    requireAction(item, 'link');
    const choices = item.candidates
      .map(candidate => `${candidate.id} (${candidate.name})`)
      .join(', ');
    let chosen;
    if (hubId === undefined) {
      if (item.candidates.length !== 1) {
        throw new UsageError(`Choose --hub-id from: ${choices}.`);
      }
      chosen = item.candidates[0].id;
    } else {
      chosen = Number(hubId);
      if (!item.candidates.some(candidate => candidate.id === chosen)) {
        throw new UsageError(
          `Hub application ${hubId} is not a candidate for ${key}. Choose --hub-id from: ${choices}.`,
        );
      }
    }
    return connect(key, { hubId: chosen });
  });
}

export async function register({ key }) {
  return withLock(async () => {
    const model = await hubModel();
    const { item, sample } = findSample(model, key);
    if (
      item.connected &&
      ['catalog-link', 'catalog-register'].includes(item.path) &&
      item.connectedHubId !== null
    ) {
      return completeConnected(item);
    }
    requireAction(item, 'register');
    const created = await createApplication(model.origin, sample.hub);
    log(`${key}: created Hub application ${created.id}`);
    return connect(key, { hubId: created.id, createdBy: 'register' });
  });
}

/**
 * Returns imported, linked, and registered samples to their initial stage and
 * deletes the Hub applications `register` created (with `hub`, also the ones
 * `push` created). Analysis profiles and archetypes are never deleted.
 */
export async function reset({ yes, hub }) {
  if (!yes) {
    throw new UsageError(
      'yarn samples reset deletes Hub applications; repeat it with --yes.',
    );
  }
  return withLock(async () => {
    const origin = hubOrigin();
    const { samples } = await loadSamples();
    const state = await readState(origin.origin);
    const deleted = [];
    const skipped = [];
    const kept = {};
    for (const [key, entry] of Object.entries(state)) {
      const owned =
        entry.createdBy === 'register' || (hub && entry.createdBy === 'push');
      const sample = samples.find(candidate => candidate.key === key);
      if (owned && sample) {
        let record;
        try {
          record = await getJson(origin, `/applications/${entry.hubId}`);
        } catch (error) {
          if (error.status !== 404) throw error;
        }
        if (record?.name === sample.hub.name) {
          await deleteResource(origin, `/applications/${entry.hubId}`);
          log(`  deleted  ${key} (Hub id ${entry.hubId})`);
          deleted.push({ key, hubId: entry.hubId });
          continue;
        }
        log(
          `  skipped  ${key}: Hub application ${entry.hubId} ${
            record ? `is now "${record.name}"` : 'no longer exists'
          }`,
        );
        skipped.push({ key, hubId: entry.hubId });
      } else if (entry.createdBy === 'push') {
        // Keep provenance so a later `reset --hub` can still delete it.
        kept[key] = { hubId: entry.hubId, createdBy: 'push' };
      }
    }
    await writeState(origin.origin, kept);
    log('Samples restored to their initial stage.');
    await regenerateCatalog();
    return { ok: true, deleted, skipped };
  });
}
