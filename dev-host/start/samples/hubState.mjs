// Phase rules copied from plugins/mta/src/hooks/migrationState.ts, so the
// samples tooling and the migration tab agree on an application's state.

export function isDiscoveryTask(task) {
  return (
    task.kind === 'language-discovery' ||
    task.kind === 'tech-discovery' ||
    task.addon === 'language-discovery' ||
    task.data?.mode?.discovery === true
  );
}

export function isAnalysisTask(task) {
  return (
    !isDiscoveryTask(task) &&
    (task.kind === 'analyzer' || task.addon === 'analyzer')
  );
}

function isTaskActive(task) {
  return [
    'Created',
    'Ready',
    'Postponed',
    'QuotaBlocked',
    'Pending',
    'Running',
  ].includes(task.state);
}

function getLatestKonveyorTask(tasks) {
  return tasks.reduce((latest, task) => {
    if (!isAnalysisTask(task) && !isDiscoveryTask(task)) return latest;
    return !latest || task.id > latest.id ? task : latest;
  }, undefined);
}

/**
 * Summarizes an application's Hub tasks as not-started, running, discovered,
 * analyzed, or failed. `error` is filled in by callers for failed tasks.
 */
export function classify(tasks) {
  const active = getLatestKonveyorTask(tasks.filter(isTaskActive));
  if (active) return { state: 'running', taskId: active.id };
  const latest = getLatestKonveyorTask(tasks);
  if (!latest) return { state: 'not-started' };
  if (latest.state === 'Succeeded') {
    return {
      state: isDiscoveryTask(latest) ? 'discovered' : 'analyzed',
      taskId: latest.id,
    };
  }
  // Failed, Canceled, or any other terminal state.
  return { state: 'failed', taskId: latest.id };
}
