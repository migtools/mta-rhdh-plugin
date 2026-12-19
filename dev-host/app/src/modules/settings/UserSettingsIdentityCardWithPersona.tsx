import { Badge, Text } from '@backstage/ui';
import { EntityRefLinks } from '@backstage/plugin-catalog-react';
import { useUserProfile } from '@backstage/plugin-user-settings';
import { usePersonaRole } from '@internal/backstage-plugin-mta';
import { SettingsCard } from './SettingsCard';
import styles from './SettingsCard.module.css';

const ROLE_LABELS: Record<string, string> = {
  architect: 'Architect',
  developer: 'Developer',
};

/** The signed-in identity, its ownership refs, and the MTA persona it maps to. */
export function UserSettingsIdentityCardWithPersona() {
  const { backstageIdentity, loading: profileLoading } = useUserProfile();
  const { role, loading: roleLoading } = usePersonaRole();

  if (profileLoading || !backstageIdentity) {
    return (
      <SettingsCard title="Backstage identity">
        <Text as="p" color="secondary">
          {profileLoading ? 'Loading identity…' : 'No Backstage identity'}
        </Text>
      </SettingsCard>
    );
  }

  return (
    <SettingsCard title="Backstage identity">
      <dl className={styles.details}>
        <dt>
          <Text as="span" color="secondary">
            User entity
          </Text>
        </dt>
        <dd>
          <EntityRefLinks entityRefs={[backstageIdentity.userEntityRef]} />
        </dd>
        <dt>
          <Text as="span" color="secondary">
            Ownership entities
          </Text>
        </dt>
        <dd>
          <EntityRefLinks entityRefs={backstageIdentity.ownershipEntityRefs} />
        </dd>
        <dt>
          <Text as="span" color="secondary">
            MTA persona
          </Text>
        </dt>
        <dd>
          <Badge size="small">
            {roleLoading ? 'Loading…' : ROLE_LABELS[role] ?? 'None'}
          </Badge>
        </dd>
      </dl>
    </SettingsCard>
  );
}
