import { component, repositoryAnnotations } from '../catalog.mjs';

const HUB_SOURCED = ['startup-import', 'hub-import'];

/**
 * Components for the samples that are in the catalog. Hub-sourced paths copy
 * the Hub record; catalog-defined paths use the manifest. Only connected
 * samples carry konveyor.io/application-id.
 */
export function sampleComponents({ status, samples, apps }) {
  return status.samples.flatMap(item => {
    if (!item.inCatalog) return [];
    const sample = samples.find(candidate => candidate.key === item.key);
    const source = HUB_SOURCED.includes(item.path)
      ? apps.find(app => app.id === item.connectedHubId)
      : sample.hub;
    if (!source) return [];
    return [
      component({
        name: sample.name,
        title: source.name,
        description:
          source.description || `Application ${source.name} in Konveyor Hub`,
        annotations: {
          ...(item.connected
            ? { 'konveyor.io/application-id': String(item.connectedHubId) }
            : {}),
          ...repositoryAnnotations(source.repository),
        },
        assignedDeveloper: sample.assignedDeveloper,
      }),
    ];
  });
}
