import { hubOrigin, listApplications } from './hub.mjs';
import { connectedComponents } from './catalog.mjs';
import { sampleComponents } from './samples/components.mjs';
import { loadModel } from './samples/model.mjs';

async function snapshot(log) {
  const origin = hubOrigin();
  const applications = await listApplications(origin);
  log(`Read ${applications.length} Hub applications from ${origin.origin}/hub`);
  return connectedComponents(applications);
}

/** Sample Components in their recorded Hub/catalog stages; never writes to Hub. */
async function samples(log) {
  const model = await loadModel();
  if (model.status.hubError) throw new Error(model.status.hubError);
  log(`Read sample state from ${model.status.hubOrigin}/hub`);
  for (const item of model.status.samples) {
    if (item.problem) log(`  warning  ${item.key}: ${item.problem}`);
    else if (!item.ready) {
      log(
        `  warning  ${item.key}: Hub state is ${item.hub.state}, expected ${item.expect}; run yarn samples push`,
      );
    }
  }
  return sampleComponents(model);
}

/**
 * Development data scenarios. Each `prepare` returns the Components written to
 * dev-host/.generated/catalog.yaml, which dev-host/app-config.yaml always loads.
 */
export const scenarios = [
  {
    id: 'samples',
    label: 'Development samples',
    description:
      'Read-only: sample Components in their Hub/catalog connection stages (run yarn samples push first).',
    prepare: samples,
  },
  {
    id: 'live',
    label: 'Live Hub snapshot',
    description:
      'Read-only: every Hub application becomes a connected Component.',
    prepare: snapshot,
  },
  {
    id: 'offline',
    label: 'Offline (no Hub)',
    description:
      'No Hub calls: personas plus the catalog-defined sample Components, unconnected.',
    prepare: async () => sampleComponents(await loadModel({ offline: true })),
  },
];
