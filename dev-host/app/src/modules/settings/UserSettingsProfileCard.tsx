import {
  errorApiRef,
  identityApiRef,
  useAnalytics,
  useApi,
} from '@backstage/core-plugin-api';
import { useUserProfile } from '@backstage/plugin-user-settings';
import {
  Avatar,
  ButtonIcon,
  Menu,
  MenuItem,
  MenuTrigger,
  Text,
} from '@backstage/ui';
import { RiLogoutBoxRLine, RiMore2Line } from '@remixicon/react';
import { SettingsCard } from './SettingsCard';
import styles from './SettingsCard.module.css';

/**
 * BUI version of the user-settings Profile card: avatar, display name, email,
 * and the account menu with Sign out.
 */
export function UserSettingsProfileCard() {
  const { profile, displayName } = useUserProfile();
  const identityApi = useApi(identityApiRef);
  const errorApi = useApi(errorApiRef);
  const analytics = useAnalytics();

  return (
    <SettingsCard title="Profile">
      <div className={styles.profile}>
        <Avatar
          src={profile.picture ?? ''}
          name={displayName}
          size="x-large"
          purpose="decoration"
        />
        <div className={styles.profileText}>
          <Text as="p" weight="bold">
            {displayName}
          </Text>
          {profile.email && (
            <Text as="p" variant="body-small" color="secondary">
              {profile.email}
            </Text>
          )}
        </div>
        <MenuTrigger>
          <ButtonIcon
            aria-label="Account menu"
            variant="tertiary"
            icon={<RiMore2Line />}
          />
          <Menu placement="bottom end">
            <MenuItem
              iconStart={<RiLogoutBoxRLine size={16} />}
              onAction={() => {
                identityApi.signOut().catch(error => errorApi.post(error));
                analytics.captureEvent('signOut', 'success');
              }}
            >
              Sign out
            </MenuItem>
          </Menu>
        </MenuTrigger>
      </div>
    </SettingsCard>
  );
}
