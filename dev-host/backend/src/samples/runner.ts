import { spawn } from 'node:child_process';
import path from 'node:path';

// The backend runs with cwd dev-host/backend, like the catalog file locations.
const SCRIPT = path.resolve(process.cwd(), '../start/samples.mjs');
const REPO_ROOT = path.resolve(process.cwd(), '../..');

/** The CLI's single JSON document: a command result or `{ ok: false, error }`. */
export type CliOutput = { ok?: boolean; error?: string } & Record<
  string,
  unknown
>;

export type CliResult = { exitCode: number; result: CliOutput };

/** Runs `yarn samples <args> --json`, streaming its stderr log lines. */
export function runCli(
  args: string[],
  onLog?: (line: string) => void,
): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, ...args, '--json'], {
      cwd: REPO_ROOT,
      env: process.env,
    });
    let stdout = '';
    let pending = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) if (line.trim()) onLog?.(line);
    });
    child.on('error', reject);
    child.on('close', code => {
      if (pending.trim()) onLog?.(pending);
      const exitCode = code ?? 1;
      try {
        resolve({ exitCode, result: JSON.parse(stdout) });
      } catch {
        resolve({
          exitCode: exitCode || 1,
          result: {
            ok: false,
            error: `yarn samples ${args.join(' ')} printed no JSON result`,
          },
        });
      }
    });
  });
}
