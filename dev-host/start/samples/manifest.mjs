import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { UsageError } from './errors.mjs';

const samplesDirectory = new URL('../../data/samples/', import.meta.url);

/** Catalog paths and their user-visible labels, in display order. */
export const PATH_LABELS = {
  'startup-import': 'Imported from Hub at startup',
  'startup-link': 'Defined in catalog, linked at startup',
  'hub-import': 'In Hub only: import to catalog',
  'catalog-link': 'In catalog only: link to Hub application',
  'catalog-register': 'In catalog only: add to Hub',
};
export const PATHS = Object.keys(PATH_LABELS);

const EXPECTS = ['discovered', 'analyzed', 'failed'];
const NAME = /^[a-z0-9-]{1,63}$/;
const DEVELOPER = /^user:default\/[a-z0-9-]+$/;
const nonEmpty = value => typeof value === 'string' && value.length > 0;

async function readYaml(file) {
  const data = parse(await readFile(new URL(file, samplesDirectory), 'utf8'));
  if (data?.version !== 1) throw new UsageError(`${file}: version must be 1`);
  return data;
}

function checkList(file, value, field) {
  if (!Array.isArray(value)) {
    throw new UsageError(`${file}: ${field} must be a list`);
  }
  return value;
}

/**
 * Loads data/samples/applications.yaml and catalog.yaml. Samples keep the
 * applications.yaml order and combine both files' fields.
 */
export async function loadSamples() {
  const APPS = 'applications.yaml';
  const CATALOG = 'catalog.yaml';
  const applications = await readYaml(APPS);
  const catalog = await readYaml(CATALOG);
  const fail = (file, key, problem) => {
    throw new UsageError(`${file}: ${key}: ${problem}`);
  };

  const analysisProfiles = checkList(
    APPS,
    applications.analysisProfiles,
    'analysisProfiles',
  );
  const profileNames = new Set();
  for (const profile of analysisProfiles) {
    if (!nonEmpty(profile?.name)) fail(APPS, 'analysisProfiles', 'name');
    if (profileNames.has(profile.name)) {
      fail(APPS, profile.name, 'analysis profile is defined more than once');
    }
    profileNames.add(profile.name);
    if (
      !Array.isArray(profile.targets) ||
      !profile.targets.length ||
      !profile.targets.every(nonEmpty)
    ) {
      fail(APPS, profile.name, 'targets must be a non-empty list of names');
    }
  }

  const archetypes = checkList(APPS, applications.archetypes, 'archetypes');
  for (const archetype of archetypes) {
    if (!nonEmpty(archetype?.name)) fail(APPS, 'archetypes', 'name');
    for (const criterion of checkList(
      APPS,
      archetype.criteria,
      `${archetype.name}: criteria`,
    )) {
      if (!nonEmpty(criterion?.category) || !nonEmpty(criterion?.tag)) {
        fail(APPS, archetype.name, 'criteria need a category and a tag');
      }
    }
    for (const profile of checkList(
      APPS,
      archetype.profiles,
      `${archetype.name}: profiles`,
    )) {
      if (!nonEmpty(profile?.name)) {
        fail(APPS, archetype.name, 'profiles need a name');
      }
      if (!profileNames.has(profile.analysisProfile)) {
        fail(
          APPS,
          archetype.name,
          `unknown analysis profile "${profile.analysisProfile}"`,
        );
      }
    }
  }

  const keys = new Set();
  const hubNames = new Set();
  const entries = checkList(APPS, applications.applications, 'applications');
  for (const app of entries) {
    const key = app?.key;
    if (typeof key !== 'string' || !NAME.test(key)) {
      fail(APPS, String(key), 'key must match [a-z0-9-]{1,63}');
    }
    if (keys.has(key)) fail(APPS, key, 'key is defined more than once');
    keys.add(key);
    if (!nonEmpty(app.hub?.name)) fail(APPS, key, 'hub.name is required');
    if (hubNames.has(app.hub.name)) {
      fail(APPS, key, `hub.name "${app.hub.name}" is used more than once`);
    }
    hubNames.add(app.hub.name);
    if (!nonEmpty(app.hub.repository?.url)) {
      fail(APPS, key, 'hub.repository.url is required');
    }
    if (!nonEmpty(app.hub.repository.branch)) {
      fail(APPS, key, 'hub.repository.branch is required');
    }
    if (typeof app.preload !== 'boolean') {
      fail(APPS, key, 'preload must be true or false');
    }
    if (app.preload !== (app.expect !== undefined)) {
      fail(APPS, key, 'expect is required exactly when preload is true');
    }
    if (app.preload && !EXPECTS.includes(app.expect)) {
      fail(APPS, key, `expect must be one of ${EXPECTS.join(', ')}`);
    }
    if ((app.expect === 'analyzed') !== (app.analysisProfile !== undefined)) {
      fail(
        APPS,
        key,
        'analysisProfile is required exactly when expect is analyzed',
      );
    }
    if (
      app.analysisProfile !== undefined &&
      !profileNames.has(app.analysisProfile)
    ) {
      fail(APPS, key, `unknown analysis profile "${app.analysisProfile}"`);
    }
  }

  const components = new Map();
  const names = new Set();
  for (const component of checkList(
    CATALOG,
    catalog.components,
    'components',
  )) {
    const app = component?.app;
    if (!keys.has(app)) fail(CATALOG, String(app), 'unknown app');
    if (components.has(app)) fail(CATALOG, app, 'app is listed more than once');
    if (!PATHS.includes(component.path)) {
      fail(CATALOG, app, `path must be one of ${PATHS.join(', ')}`);
    }
    if (typeof component.name !== 'string' || !NAME.test(component.name)) {
      fail(CATALOG, app, 'name must match [a-z0-9-]{1,63}');
    }
    if (names.has(component.name)) {
      fail(CATALOG, app, `name "${component.name}" is used more than once`);
    }
    names.add(component.name);
    if (
      component.assignedDeveloper !== undefined &&
      (typeof component.assignedDeveloper !== 'string' ||
        !DEVELOPER.test(component.assignedDeveloper))
    ) {
      fail(CATALOG, app, 'assignedDeveloper must be a user:default/<name> ref');
    }
    components.set(app, component);
  }

  const samples = entries.map(app => {
    const component = components.get(app.key);
    if (!component) fail(CATALOG, app.key, 'app is missing');
    const preload = component.path !== 'catalog-register';
    if (app.preload !== preload) {
      fail(CATALOG, app.key, `${component.path} requires preload: ${preload}`);
    }
    return {
      key: app.key,
      preload: app.preload,
      expect: app.expect ?? null,
      analysisProfile: app.analysisProfile ?? null,
      hub: app.hub,
      path: component.path,
      name: component.name,
      assignedDeveloper: component.assignedDeveloper ?? null,
    };
  });

  return { analysisProfiles, archetypes, samples };
}
