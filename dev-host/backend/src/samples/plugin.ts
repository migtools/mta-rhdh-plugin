import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { createRouter } from './router';

/**
 * Development only: exposes `yarn samples` (dev-host/start/samples.mjs) at
 * /api/dev-samples for the dev host's Sample data page (/sample-data).
 */
export default createBackendPlugin({
  pluginId: 'dev-samples',
  register(env) {
    env.registerInit({
      deps: {
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
      },
      async init({ httpRouter, logger }) {
        httpRouter.use(createRouter({ logger }));
      },
    });
  },
});
