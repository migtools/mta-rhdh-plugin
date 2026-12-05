import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { UsageError } from './errors.mjs';

const generatedDirectory = new URL('../../.generated/', import.meta.url);
const stateFile = new URL('samples-state.json', generatedDirectory);
const lockFile = new URL('samples.lock', generatedDirectory);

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
  const temporary = new URL('samples-state.json.tmp', generatedDirectory);
  await writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`);
  await rename(temporary, stateFile);
}

async function acquire(retry) {
  try {
    const handle = await open(lockFile, 'wx');
    await handle.writeFile(String(process.pid));
    await handle.close();
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const pid = Number((await readFile(lockFile, 'utf8')).trim());
    let alive = true;
    try {
      process.kill(pid, 0);
    } catch (probe) {
      alive = probe.code !== 'ESRCH';
    }
    if (alive || !retry) {
      throw new UsageError(
        `Another yarn samples command (pid ${pid}) is running.`,
      );
    }
    await rm(lockFile, { force: true });
    await acquire(false);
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
