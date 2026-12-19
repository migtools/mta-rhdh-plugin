import { LoggerService } from '@backstage/backend-plugin-api';
import express, { Request, Response } from 'express';
import { runCli } from './runner';

const KEY = /^[a-z0-9-]{1,63}$/;
const LOG_LINES = 200;

type Job = {
  id: number;
  command: string;
  startedAt: string;
  finishedAt?: string;
  exitCode?: number;
  log: string[];
  result?: unknown;
};

const errorBody = (message = 'yarn samples failed without a message.') => ({
  error: { message },
});

/**
 * HTTP adapter for `yarn samples`, used by the Sample data page. One
 * job slot serializes the mutating commands; status is read-only and runs
 * while a job is active.
 */
export function createRouter({ logger }: { logger: LoggerService }) {
  const router = express.Router();
  router.use(express.json());
  let job: Job | null = null;
  let nextId = 1;

  const busy = () => job !== null && job.finishedAt === undefined;
  const startJob = (command: string): Job => {
    job = {
      id: nextId++,
      command,
      startedAt: new Date().toISOString(),
      log: [],
    };
    return job;
  };
  const appendLog = (current: Job) => (line: string) => {
    current.log.push(line);
    if (current.log.length > LOG_LINES) current.log.shift();
  };
  const finishJob = (current: Job, exitCode: number, result: unknown) => {
    current.exitCode = exitCode;
    current.result = result;
    current.finishedAt = new Date().toISOString();
  };

  router.get('/status', async (_req: Request, res: Response) => {
    const jobAtStart = job ? { ...job, log: [...job.log] } : null;
    try {
      const { exitCode, result } = await runCli(['status']);
      if (exitCode === 0) res.json({ status: result, job: jobAtStart });
      else
        res.status(500).json({ ...errorBody(result.error), job: jobAtStart });
    } catch (error) {
      res.status(500).json({ ...errorBody(String(error)), job: jobAtStart });
    }
  });

  router.post('/push', (_req: Request, res: Response) => {
    if (busy()) {
      res.status(409).json(errorBody('A sample command is already running.'));
      return;
    }
    const current = startJob('push');
    runCli(['push'], appendLog(current))
      .then(({ exitCode, result }) => finishJob(current, exitCode, result))
      .catch(error => {
        logger.error(`yarn samples push failed to run: ${error}`);
        finishJob(current, 1, { ok: false, error: String(error) });
      });
    res.status(202).json({ job: current });
  });

  /** Runs a short mutating command in the job slot and maps its exit code. */
  async function runAction(res: Response, args: string[]) {
    if (busy()) {
      res.status(409).json(errorBody('A sample command is already running.'));
      return;
    }
    const current = startJob(args.join(' '));
    try {
      const { exitCode, result } = await runCli(args, appendLog(current));
      finishJob(current, exitCode, result);
      if (exitCode === 0) res.json({ result });
      else res.status(exitCode === 2 ? 409 : 502).json(errorBody(result.error));
    } catch (error) {
      finishJob(current, 1, { ok: false, error: String(error) });
      res.status(502).json(errorBody(String(error)));
    }
  }

  router.post(
    '/samples/:key/:action(import|link|register)',
    async (req: Request, res: Response) => {
      const { key, action } = req.params;
      if (!KEY.test(key)) {
        res.status(400).json(errorBody('Invalid sample key.'));
        return;
      }
      const args = [action, key];
      if (action === 'link') {
        const hubId = req.body?.hubId;
        if (!Number.isSafeInteger(hubId) || hubId <= 0) {
          res.status(400).json(errorBody('hubId must be a positive integer.'));
          return;
        }
        args.push('--hub-id', String(hubId));
      }
      await runAction(res, args);
    },
  );

  router.post('/reset', async (_req: Request, res: Response) => {
    await runAction(res, ['reset', '--yes']);
  });

  return router;
}
