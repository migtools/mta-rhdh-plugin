// Minimal Konveyor Hub access for development startup scenarios and samples.
// Requests go through the Konveyor UI origin's /hub proxy, like mta-backend.

const REQUEST_TIMEOUT_MS = 15_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 1_000;

export function hubOrigin() {
  const configured = process.env.MTA_HUB_BASE_URL;
  if (!configured) {
    throw new Error(
      'Set MTA_HUB_BASE_URL (environment or .env) to the Konveyor UI origin, or choose the offline scenario.',
    );
  }
  const origin = new URL(configured);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    origin.username ||
    origin.password
  ) {
    throw new Error(
      'MTA_HUB_BASE_URL must be the UI origin only, without /hub, credentials, or a query string.',
    );
  }
  return origin;
}

async function hubRequest(origin, path, init = {}) {
  const url = new URL(`/hub${path}`, origin);
  let response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { Accept: 'application/json', ...init.headers },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(
      `Hub request ${init.method ?? 'GET'} ${url} failed: ${error.message}`,
    );
  }
  if (!response.ok) {
    throw Object.assign(
      new Error(
        `Hub request ${init.method ?? 'GET'} ${url} failed (${
          response.status
        }): ${await response.text()}`,
      ),
      { status: response.status },
    );
  }
  return response;
}

const jsonBody = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export async function getJson(origin, path) {
  return (await hubRequest(origin, path)).json();
}

export async function postJson(origin, path, body) {
  return (await hubRequest(origin, path, jsonBody('POST', body))).json();
}

/** PUT whose response body (often 204 No Content) is ignored. */
export async function putJson(origin, path, body) {
  await (await hubRequest(origin, path, jsonBody('PUT', body))).text();
}

export async function deleteResource(origin, path) {
  await (await hubRequest(origin, path, { method: 'DELETE' })).text();
}

/** Every item of a paginated Hub collection, following X-Total. */
export async function listAll(origin, path) {
  const separator = path.includes('?') ? '&' : '?';
  const items = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await hubRequest(
      origin,
      `${path}${separator}offset=${page * PAGE_SIZE}&limit=${PAGE_SIZE}`,
    );
    const pageItems = await response.json();
    if (!Array.isArray(pageItems)) {
      throw new Error(`Hub collection ${path} must be an array.`);
    }
    items.push(...pageItems);
    const total = response.headers.get('X-Total');
    const done =
      total !== null
        ? items.length >= Number(total)
        : pageItems.length < PAGE_SIZE;
    if (done || pageItems.length === 0) return items;
  }
  throw new Error(`Hub collection ${path} exceeded ${MAX_PAGES} pages.`);
}

export async function listApplications(origin) {
  const applications = await listAll(origin, '/applications');
  for (const application of applications) assertApplication(application);
  return applications;
}

export async function listApplicationTasks(origin, appId) {
  return listAll(
    origin,
    `/tasks?filter=${encodeURIComponent(`application.id:${appId}`)}`,
  );
}

/** Submits an already-created Hub task. */
export async function submitCreatedTask(origin, taskId) {
  await putJson(origin, `/tasks/${taskId}/submit`, { id: taskId });
}

/** Creates and submits a task, like KonveyorClient.createAndSubmitTask. */
export async function submitTask(origin, task) {
  const created = await postJson(origin, '/tasks', task);
  await submitCreatedTask(origin, created.id);
  return getJson(origin, `/tasks/${created.id}`);
}

export async function createApplication(origin, body) {
  const created = await postJson(origin, '/applications', body);
  assertApplication(created);
  return created;
}

export function assertApplication(application) {
  if (
    !Number.isSafeInteger(application?.id) ||
    application.id <= 0 ||
    typeof application.name !== 'string'
  ) {
    throw new Error('Hub returned an application without a valid id and name.');
  }
}
