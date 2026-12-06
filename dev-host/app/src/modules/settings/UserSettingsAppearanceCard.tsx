import { useEffect, useState, type ReactElement } from 'react';
import {
  appLanguageApiRef,
  appThemeApiRef,
  useApi,
} from '@backstage/frontend-plugin-api';
import { useSidebarPinState } from '@backstage/core-components';
import {
  Select,
  Switch,
  Text,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import { RiContrastLine, RiMoonLine, RiSunLine } from '@remixicon/react';
import { SettingsCard } from './SettingsCard';
import styles from './SettingsCard.module.css';

const AUTO = 'auto';
const THEME_ICONS: Record<string, ReactElement> = {
  light: <RiSunLine size={16} />,
  dark: <RiMoonLine size={16} />,
};
// Built-in themes use the same short names as the upstream card.
const THEME_NAMES: Record<string, string> = { light: 'Light', dark: 'Dark' };

/** Follows an API observable, starting from its current value. */
function useObservedValue<T>(
  subscribe: (next: (value: T) => void) => { unsubscribe(): void },
  initial: T,
): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const subscription = subscribe(setValue);
    return () => subscription.unsubscribe();
  }, [subscribe]);
  return value;
}

function Setting({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactElement;
}) {
  return (
    <div className={styles.setting}>
      <div className={styles.settingText}>
        <Text as="span">{title}</Text>
        <Text as="span" variant="body-small" color="secondary">
          {description}
        </Text>
      </div>
      {children}
    </div>
  );
}

function languageName(language: string): string {
  try {
    const name = new Intl.DisplayNames([language], { type: 'language' }).of(
      language,
    );
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : language;
  } catch {
    return language;
  }
}

/**
 * BUI version of the user-settings Appearance card: theme, language (only
 * when the app offers more than one), and sidebar pinning (not on mobile).
 */
export function UserSettingsAppearanceCard() {
  const themeApi = useApi(appThemeApiRef);
  const languageApi = useApi(appLanguageApiRef);
  const { isPinned, isMobile, toggleSidebarPinState } = useSidebarPinState();

  const [subscribeTheme] = useState(
    () => (next: (id: string | undefined) => void) =>
      themeApi.activeThemeId$().subscribe(next),
  );
  const activeThemeId = useObservedValue(
    subscribeTheme,
    themeApi.getActiveThemeId(),
  );
  const [subscribeLanguage] = useState(
    () => (next: (value: { language: string }) => void) =>
      languageApi.language$().subscribe(next),
  );
  const { language } = useObservedValue(
    subscribeLanguage,
    languageApi.getLanguage(),
  );
  const { languages } = languageApi.getAvailableLanguages();
  const themes = themeApi.getInstalledThemes();

  return (
    <SettingsCard title="Appearance">
      <div className={styles.settings}>
        <Setting title="Theme" description="Change the theme mode">
          <ToggleButtonGroup
            aria-label="Theme"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[activeThemeId ?? AUTO]}
            onSelectionChange={keys => {
              const [id] = [...keys];
              themeApi.setActiveThemeId(
                themes.some(theme => theme.id === id) ? String(id) : undefined,
              );
            }}
          >
            {themes.map(theme => (
              <ToggleButton
                key={theme.id}
                id={theme.id}
                size="small"
                iconStart={THEME_ICONS[theme.id]}
              >
                {THEME_NAMES[theme.id] ?? (theme.title || theme.id)}
              </ToggleButton>
            ))}
            <ToggleButton
              id={AUTO}
              size="small"
              iconStart={<RiContrastLine size={16} />}
            >
              Auto
            </ToggleButton>
          </ToggleButtonGroup>
        </Setting>
        {languages.length > 1 && (
          <Setting title="Language" description="Change the language">
            <Select
              aria-label="Language"
              selectionMode="single"
              options={languages.map(id => ({
                id,
                label: languageName(id),
              }))}
              value={language}
              onChange={key => key && languageApi.setLanguage(String(key))}
            />
          </Setting>
        )}
        {!isMobile && (
          <Setting
            title="Pin sidebar"
            description="Prevent the sidebar from collapsing"
          >
            <Switch
              aria-label="Pin sidebar"
              isSelected={isPinned}
              onChange={() => toggleSidebarPinState()}
            />
          </Setting>
        )}
      </div>
    </SettingsCard>
  );
}
