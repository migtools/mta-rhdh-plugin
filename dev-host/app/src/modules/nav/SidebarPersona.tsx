import { useSidebarOpenState } from '@backstage/core-components';
import { usePersonaRole } from '@internal/backstage-plugin-mta';
import styles from './SidebarPersona.module.css';

const ROLE_LABELS: Record<string, string> = {
  architect: 'Architect',
  developer: 'Developer',
};

/**
 * The signed-in user's MTA persona, so it is visible on every page while
 * switching between dev users. Collapsed, the sidebar shows its initial.
 */
export function SidebarPersona() {
  const { isOpen } = useSidebarOpenState();
  const { role, loading } = usePersonaRole();
  if (loading) return null;

  const label = ROLE_LABELS[role] ?? 'No persona';
  const tone = role === 'architect' ? styles.architect : styles.neutral;

  return (
    <div
      className={isOpen ? styles.root : styles.rootClosed}
      role="status"
      aria-label={`Active persona: ${label}`}
      title={`Active persona: ${label}`}
    >
      {isOpen && <span className={styles.caption}>Persona</span>}
      <span className={`${styles.chip} ${tone}`} aria-hidden>
        {isOpen ? label : label.charAt(0)}
      </span>
    </div>
  );
}
