import type { ReactNode } from 'react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import styles from './SettingsCard.module.css';

/** The card frame every card on the settings General tab uses. */
export function SettingsCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <Card className={styles.card}>
      <CardHeader className={styles.cardHeader}>
        <Text as="h2" variant="title-x-small" weight="bold">
          {title}
        </Text>
      </CardHeader>
      <CardBody className={styles.cardBody}>{children}</CardBody>
    </Card>
  );
}
