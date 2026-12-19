import { Grid } from '@backstage/ui';
import { MtaPersonaCard } from '@internal/backstage-plugin-mta';
import { UserSettingsAppearanceCard } from './UserSettingsAppearanceCard';
import { UserSettingsIdentityCardWithPersona } from './UserSettingsIdentityCardWithPersona';
import { UserSettingsProfileCard } from './UserSettingsProfileCard';

/*
 * The upstream Profile and Appearance cards are Material-UI, so the dev host
 * renders BUI versions of them; all four cards share the SettingsCard frame.
 */
export function UserSettingsGeneralWithMta() {
  return (
    <Grid.Root columns={{ initial: '1', md: '2' }} gap="6" p="6">
      <Grid.Item>
        <UserSettingsProfileCard />
      </Grid.Item>
      <Grid.Item>
        <UserSettingsAppearanceCard />
      </Grid.Item>
      <Grid.Item>
        <UserSettingsIdentityCardWithPersona />
      </Grid.Item>
      <Grid.Item>
        <MtaPersonaCard />
      </Grid.Item>
    </Grid.Root>
  );
}
