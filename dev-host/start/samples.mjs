// `yarn samples` entry point: development sample data across Hub and catalog.
//
//   yarn samples push                    create profiles, archetype, and preloaded apps; wait for expected states
//   yarn samples status                  every sample's Hub state, catalog connection, and actions
//   yarn samples import <key>            hub-import: add the Hub application to the catalog
//   yarn samples link <key> [--hub-id N] catalog-link/register: connect to a Hub application
//   yarn samples register <key>          catalog-link/register: add to Hub and connect
//   yarn samples reset [--hub] --yes     restore initial stages (--hub also deletes pushed apps)
//
// --json writes one JSON document to stdout (logs stay on stderr).
// Exit codes: 0 success, 2 usage or availability problem, 1 anything else.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  importSample,
  link,
  push,
  register,
  reset,
  status,
  UsageError,
} from './samples/commands.mjs';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));

const COMMANDS = {
  push: { run: push },
  status: { run: status },
  import: { run: importSample, key: true },
  link: { run: link, key: true },
  register: { run: register, key: true },
  reset: { run: reset },
};

function parseCommandLine() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        'hub-id': { type: 'string' },
        yes: { type: 'boolean' },
        hub: { type: 'boolean' },
        json: { type: 'boolean' },
      },
    });
  } catch (error) {
    if (error.code?.startsWith('ERR_PARSE_ARGS_')) {
      throw new UsageError(error.message);
    }
    throw error;
  }
}

async function main(json) {
  const { values, positionals } = parseCommandLine();
  const [name, key, ...extra] = positionals;
  const command = COMMANDS[name];
  if (!command) {
    throw new UsageError(
      `Unknown command "${name ?? ''}". Use one of: ${Object.keys(
        COMMANDS,
      ).join(', ')}.`,
    );
  }
  if (command.key ? !key || extra.length : key !== undefined) {
    throw new UsageError(
      command.key
        ? `Usage: yarn samples ${name} <key>`
        : `yarn samples ${name} takes no arguments.`,
    );
  }

  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const result = await command.run({
    json,
    key,
    hubId: values['hub-id'],
    yes: values.yes,
    hub: values.hub,
  });
  if (json) process.stdout.write(`${JSON.stringify(result)}\n`);
  if (result?.ok === false) process.exitCode = 1;
}

const json = process.argv.includes('--json');
main(json).catch(error => {
  if (json) {
    process.stdout.write(
      `${JSON.stringify({ ok: false, error: error.message })}\n`,
    );
  } else {
    console.error(`\n${error.message}`);
  }
  process.exitCode = error instanceof UsageError ? 2 : 1;
});
