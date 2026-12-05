import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { createRouter } from './router';

/**
 * Development only: exposes `yarn samples` (dev-host/start/samples.mjs) at
 * /api/dev-samples for the Sample data home panel.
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
