import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import mtaPlugin from '@internal/backstage-plugin-mta';
import { navModule } from './modules/nav';
import { homeModule } from './modules/home';
import { settingsModule } from './modules/settings';
import { devSamplesPlugin } from './modules/samples';
import authDevUsersModule from '@internal/backstage-plugin-auth-dev-users-frontend';

export default createApp({
  features: [
    catalogPlugin,
    scaffolderPlugin,
    mtaPlugin,
    navModule,
    homeModule,
    settingsModule,
    authDevUsersModule,
    devSamplesPlugin,
  ],
});
