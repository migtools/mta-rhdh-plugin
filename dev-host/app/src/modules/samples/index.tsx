import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { Container } from '@backstage/ui';
import { RiDatabase2Line } from '@remixicon/react';
import { SampleDataPanel } from './SampleDataPanel';

// The sidebar lists only pages that have a route ref.
const rootRouteRef = createRouteRef();

/**
 * Development only: the Sample data page at /sample-data, which runs
 * `yarn samples` through the dev-samples backend plugin. Its extension ID,
 * `page:dev-samples/sample-data`, places it under Settings in the sidebar.
 */
export const devSamplesPlugin = createFrontendPlugin({
  pluginId: 'dev-samples',
  extensions: [
    PageBlueprint.make({
      name: 'sample-data',
      params: {
        path: 'sample-data',
        title: 'Sample data',
        icon: <RiDatabase2Line />,
        routeRef: rootRouteRef,
        loader: async () => (
          <Container py="4">
            <SampleDataPanel />
          </Container>
        ),
      },
    }),
  ],
});
