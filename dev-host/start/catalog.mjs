import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const hostDirectory = new URL('../', import.meta.url);
const dataDirectory = new URL('../data/', import.meta.url);
const generatedDirectory = new URL('../.generated/', import.meta.url);
export const generatedCatalog = new URL('catalog.yaml', generatedDirectory);

const DEFAULT_OWNER = 'group:default/mta-architects';
const SYSTEM = 'mta-portfolio';

const VALID_NAMESPACE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const VALID_OBJECT_NAME = /^[a-z0-9](?:[a-z0-9._-]{0,61}[a-z0-9])?$/;

function normalizeGroupRef(raw) {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!value) return undefined;
  const match = value.match(/^(?:group:)?(?:([^/]+)\/)?([^/:]+)$/);
  if (!match) return undefined;
  const namespace = match[1] ?? 'default';
  const name = match[2];
  if (!VALID_NAMESPACE.test(namespace) || !VALID_OBJECT_NAME.test(name)) {
    return undefined;
  }
  return `group:${namespace}/${name}`;
}

function expandEnv(value) {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (match, name) =>
    Object.hasOwn(process.env, name) ? process.env[name] : match,
  );
}

function resolveOwner() {
  let configured;
  for (const filename of ['app-config.yaml', 'app-config.local.yaml']) {
    const file = new URL(filename, hostDirectory);
    if (!existsSync(file)) continue;
    try {
      const parsed = YAML.parse(readFileSync(file, 'utf8'));
      if (!parsed || typeof parsed !== 'object') continue;
      if (Object.hasOwn(parsed, 'mta')) {
        if (parsed.mta === null) {
          configured = undefined;
          continue;
        }
        if (
          typeof parsed.mta === 'object' &&
          Object.hasOwn(parsed.mta, 'groups')
        ) {
          if (parsed.mta.groups === null) {
            configured = undefined;
            continue;
          }
          if (
            typeof parsed.mta.groups === 'object' &&
            Object.hasOwn(parsed.mta.groups, 'architect')
          ) {
            const value = parsed.mta.groups.architect;
            configured =
              typeof value === 'string' ? expandEnv(value) : undefined;
          }
        }
      }
    } catch {
      // Ignore malformed local overrides and fall back to the default owner.
    }
  }
  return normalizeGroupRef(configured) ?? DEFAULT_OWNER;
}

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
      owner: resolveOwner(),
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
      spec: { owner: resolveOwner() },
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
