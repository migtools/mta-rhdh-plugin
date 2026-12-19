import { useEffect, useState } from 'react';
import { identityApiRef, useApi } from '@backstage/core-plugin-api';
import {
  DEFAULT_ARCHITECT_GROUP,
  DEFAULT_DEVELOPER_GROUP,
} from '../config/mtaConfig';
import { useMtaConfig } from '../config/useMtaConfig';

export type PersonaRole = 'architect' | 'developer' | 'unknown';

export interface PersonaRoleState {
  role: PersonaRole;
  loading: boolean;
}

export function usePersonaRole(): PersonaRoleState {
  const identityApi = useApi(identityApiRef);
  const config = useMtaConfig();
  const architectGroup = config.architectGroup ?? DEFAULT_ARCHITECT_GROUP;
  const developerGroup = config.developerGroup ?? DEFAULT_DEVELOPER_GROUP;
  const [state, setState] = useState<PersonaRoleState>({
    role: 'unknown',
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    identityApi
      .getBackstageIdentity()
      .then(identity => {
        if (cancelled) return;
        const groups = identity.ownershipEntityRefs.map(ref =>
          ref.toLowerCase(),
        );
        if (groups.includes(architectGroup)) {
          setState({ role: 'architect', loading: false });
        } else if (groups.includes(developerGroup)) {
          setState({ role: 'developer', loading: false });
        } else {
          setState({ role: 'unknown', loading: false });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ role: 'unknown', loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [identityApi, architectGroup, developerGroup]);

  return state;
}
