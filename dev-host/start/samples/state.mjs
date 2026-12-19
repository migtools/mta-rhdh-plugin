import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { UsageError } from './errors.mjs';

const generatedDirectory = new URL('../../.generated/', import.meta.url);
const stateFile = new URL('samples-state.json', generatedDirectory);
const lockFile = new URL('samples.lock', generatedDirectory);
const recoverLockFile = new URL('samples.lock.recover', generatedDirectory);

async function readAll() {
  try {
    return JSON.parse(await readFile(stateFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, hubs: {} };
    throw error;
  }
}

/** Per-sample entries recorded for one Hub origin, keyed by sample key. */
export async function readState(origin) {
  return (await readAll()).hubs[origin] ?? {};
}

export async function writeState(origin, entries) {
  const all = await readAll();
  if (Object.keys(entries).length) all.hubs[origin] = entries;
  else delete all.hubs[origin];
  await mkdir(generatedDirectory, { recursive: true });
  const temporary = new URL(
    `samples-state.${process.pid}.tmp`,
    generatedDirectory,
  );
  await writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`);
  await rename(temporary, stateFile);
}

async function readLockPid() {
  try {
    const pid = Number((await readFile(lockFile, 'utf8')).trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

function isPidAlive(pid) {
  if (!pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (probe) {
    return probe.code !== 'ESRCH';
  }
}

async function acquire(retry) {
  try {
    const handle = await open(lockFile, 'wx');
    try {
      await handle.writeFile(String(process.pid));
    } catch (writeError) {
      await handle.close().catch(() => {});
      await rm(lockFile, { force: true }).catch(() => {});
      throw writeError;
    }
    await handle.close();
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const pid = await readLockPid();
    if (pid === undefined && retry) {
      await acquire(false);
      return;
    }
    if (isPidAlive(pid) || !retry) {
      throw new UsageError(
        pid
          ? `Another yarn samples command (pid ${pid}) is running.`
          : 'Another yarn samples command is running.',
      );
    }
    // Serialize stale-lock recovery so a second process cannot remove a fresh
    // replacement lock created after both observed the same dead PID.
    let recoverHandle;
    try {
      recoverHandle = await open(recoverLockFile, 'wx');
    } catch (recoverError) {
      if (recoverError.code === 'EEXIST') {
        throw new UsageError(
          'Another yarn samples command is recovering the lock.',
        );
      }
      throw recoverError;
    }
    try {
      await recoverHandle.close();
      const currentPid = await readLockPid();
      if (currentPid !== undefined && currentPid !== pid) {
        throw new UsageError(
          currentPid
            ? `Another yarn samples command (pid ${currentPid}) is running.`
            : 'Another yarn samples command is running.',
        );
      }
      if (currentPid === pid) {
        await rm(lockFile, { force: true });
      }
      await acquire(false);
    } finally {
      await rm(recoverLockFile, { force: true });
    }
  }
}

/** Runs `fn` while holding the samples lock, so mutating commands never overlap. */
export async function withLock(fn) {
  await mkdir(generatedDirectory, { recursive: true });
  await acquire(true);
  try {
    return await fn();
  } finally {
    await rm(lockFile, { force: true });
  }
}
