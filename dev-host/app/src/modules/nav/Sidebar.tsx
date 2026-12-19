/*
 * The sidebar shell stays on @backstage/core-components: @backstage/ui has no
 * sidebar, and the plugin-app default nav uses the same primitives. Icons use
 * Remix Icon, the set BUI ships with.
 */
import {
  Sidebar,
  SidebarDivider,
  SidebarGroup,
  SidebarItem,
  SidebarScrollWrapper,
  SidebarSpace,
} from '@backstage/core-components';
import {
  NavContentBlueprint,
  type NavContentComponentProps,
} from '@backstage/plugin-app-react';
import { identityApiRef, useApi } from '@backstage/core-plugin-api';
import { RiLogoutBoxRLine, RiMenuLine, RiSearchLine } from '@remixicon/react';
import { SidebarLogo } from './SidebarLogo';
import { SidebarPersona } from './SidebarPersona';
import { SidebarSearchModal } from '@backstage/plugin-search';
import { UserSettingsSignInAvatar } from '@backstage/plugin-user-settings';
import { NotificationsSidebarItem } from '@backstage/plugin-notifications';

// SidebarItem takes a component with MUI's `fontSize` prop; Remix icons size by `size`.
const LogoutIcon = () => <RiLogoutBoxRLine size={24} aria-hidden />;

function AppSidebar({ navItems }: NavContentComponentProps) {
  const identityApi = useApi(identityApiRef);
  const nav = navItems.withComponent(item => (
    <SidebarItem icon={() => item.icon} to={item.href} text={item.title} />
  ));

  // Skipped items
  nav.take('page:search'); // Using search modal instead
  nav.take('page:notifications'); // Using NotificationsSidebarItem manually instead

  const handleLogout = async () => {
    try {
      sessionStorage.clear();
    } catch {
      /* noop */
    }
    try {
      await identityApi.signOut();
    } catch {
      /* noop */
    }
    window.location.href = '/';
  };

  return (
    <Sidebar>
      <SidebarLogo />
      <SidebarGroup label="Search" icon={<RiSearchLine />} to="/search">
        <SidebarSearchModal />
      </SidebarGroup>
      <SidebarDivider />
      <SidebarGroup label="Menu" icon={<RiMenuLine />}>
        {nav.take('page:home')}
        {nav.take('page:catalog')}
        {nav.take('page:scaffolder')}
        <SidebarDivider />
        <SidebarScrollWrapper>
          {nav.rest({ sortBy: 'title' })}
        </SidebarScrollWrapper>
        {nav.take('page:app-visualizer')}
      </SidebarGroup>
      <SidebarSpace />
      <SidebarDivider />
      <NotificationsSidebarItem />
      <SidebarDivider />
      <SidebarGroup label="Settings" icon={<UserSettingsSignInAvatar />}>
        <SidebarPersona />
        {nav.take('page:user-settings')}
        {nav.take('page:dev-samples/sample-data')}
      </SidebarGroup>
      <SidebarDivider />
      <SidebarItem icon={LogoutIcon} text="Log out" onClick={handleLogout} />
    </Sidebar>
  );
}

export const SidebarContent = NavContentBlueprint.make({
  params: {
    component: AppSidebar,
  },
});
