import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dataDirectory = new URL('../data/', import.meta.url);
const generatedDirectory = new URL('../.generated/', import.meta.url);
export const generatedCatalog = new URL('catalog.yaml', generatedDirectory);

const OWNER = 'group:default/mta-architects';
const SYSTEM = 'mta-portfolio';

async function loadAssignments() {
  return JSON.parse(
    await readFile(new URL('assignments.json', dataDirectory), 'utf8'),
  );
}

export function repositoryAnnotations(repository) {
  const annotations = {};
  if (repository?.url) {
    annotations['mta.konveyor.io/repo-url'] = repository.url;
    annotations['backstage.io/source-location'] = `url:${repository.url}`;
    if (repository.path)
      annotations['mta.konveyor.io/root-path'] = repository.path;
    if (repository.branch)
      annotations['mta.konveyor.io/repo-branch'] = repository.branch;
  }
  return annotations;
}

export function component({
  name,
  title,
  description,
  annotations,
  assignedDeveloper,
}) {
  if (assignedDeveloper) {
    annotations['mta.konveyor.io/assigned-developer'] = assignedDeveloper;
  }
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name, title, description, annotations },
    spec: {
      type: 'service',
      lifecycle: 'experimental',
      owner: OWNER,
      system: SYSTEM,
    },
  };
}

/** Components connected to Hub applications through their numeric Hub ID. */
export async function connectedComponents(applications) {
  const assignments = await loadAssignments();
  return applications.map(application =>
    component({
      name: `mta-application-${application.id}`,
      title: application.name,
      description:
        application.description ||
        `Application ${application.name} in Konveyor Hub`,
      annotations: {
        'konveyor.io/application-id': String(application.id),
        ...repositoryAnnotations(application.repository),
      },
      assignedDeveloper: Object.hasOwn(assignments, application.name)
        ? assignments[application.name]
        : undefined,
    }),
  );
}

export async function writeCatalog(components) {
  const entities = [
    ...components,
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'System',
      metadata: { name: SYSTEM },
      spec: { owner: OWNER },
    },
  ];
  await mkdir(generatedDirectory, { recursive: true });
  const temporary = new URL(
    `catalog.${process.pid}.${randomUUID()}.tmp`,
    generatedDirectory,
  );
  await writeFile(
    temporary,
    `${entities
      .map(entity => JSON.stringify(entity, null, 2))
      .join('\n---\n')}\n`,
  );
  await rename(temporary, generatedCatalog);
  return fileURLToPath(generatedCatalog);
}
