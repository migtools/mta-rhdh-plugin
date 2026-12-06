import {
  IdentityApi,
  ProfileInfo,
  BackstageUserIdentity,
  DiscoveryApi,
} from '@backstage/core-plugin-api';
import { DevUser } from '../hooks/useFetchDevUsers';

export class DevUserIdentity implements IdentityApi {
  private session: SessionResponse;
  private refreshPromise: Promise<SessionResponse> | null = null;
  private readonly discoveryApi: DiscoveryApi;
  private readonly userEntityRef: string;

  constructor(
    session: SessionResponse,
    discoveryApi: DiscoveryApi,
    userEntityRef: string,
  ) {
    this.session = session;
    this.discoveryApi = discoveryApi;
    this.userEntityRef = userEntityRef;
  }

  getUserId(): string {
    const ref = this.session.backstageIdentity.identity.userEntityRef;
    const match = /^([^:/]+:)?([^:/]+\/)?([^:/]+)$/.exec(ref);
    if (!match) throw new TypeError(`Invalid user entity reference "${ref}"`);
    return match[3];
  }

  async getIdToken(): Promise<string | undefined> {
    const s = await this.ensureFresh();
    return s.backstageIdentity.token;
  }

  getProfile(): ProfileInfo {
    return this.session.profile;
  }

  async getProfileInfo(): Promise<ProfileInfo> {
    const s = await this.ensureFresh();
    return s.profile;
  }

  async getBackstageIdentity(): Promise<BackstageUserIdentity> {
    const s = await this.ensureFresh();
    return s.backstageIdentity.identity;
  }

  async getCredentials(): Promise<{ token?: string }> {
    const s = await this.ensureFresh();
    return { token: s.backstageIdentity.token };
  }

  async signOut(): Promise<void> {
    try {
      sessionStorage.clear();
    } catch {
      /* noop */
    }
  }

  private async ensureFresh(): Promise<SessionResponse> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = this.fetchSession().then(s => {
      this.session = s;
      this.refreshPromise = null;
      return s;
    });
    return this.refreshPromise;
  }

  private async fetchSession(): Promise<SessionResponse> {
    const base = await this.discoveryApi.getBaseUrl('auth');
    const res = await fetch(`${base}/devUsers/refresh`, {
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-User-Entity-Ref': this.userEntityRef,
      },
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`Auth refresh failed: ${res.statusText}`);
    return res.json();
  }
}

export interface SessionResponse {
  profile: ProfileInfo;
  backstageIdentity: {
    token: string;
    identity: BackstageUserIdentity;
  };
}

/**
 * Remembers the selected dev user for this browser tab, so a reload or an HMR
 * full refresh signs the same user in again. `signOut` clears sessionStorage,
 * which forgets it.
 */
const REMEMBERED_USER_KEY = 'devUsers.userEntityRef';

export function rememberedUserEntityRef(): string | undefined {
  try {
    return sessionStorage.getItem(REMEMBERED_USER_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function forgetRememberedUser(): void {
  try {
    sessionStorage.removeItem(REMEMBERED_USER_KEY);
  } catch {
    /* storage unavailable */
  }
}

export const signInDevUser = async (
  user: Pick<DevUser, 'userEntityRef'>,
  discoveryApi: DiscoveryApi,
) => {
  let session: SessionResponse | undefined = undefined;

  try {
    const baseUrl = await discoveryApi.getBaseUrl('auth');
    const res = await fetch(`${baseUrl}/devUsers/refresh`, {
      headers: {
        'X-User-Entity-Ref': user.userEntityRef,
      },
    });
    if (!res.ok) throw new Error(res.statusText);
    session = await res.json();
  } catch (err: unknown) {
    throw new Error(
      `Sign-in failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!session) throw new Error('Sign-in failed: No session received');

  try {
    sessionStorage.setItem(REMEMBERED_USER_KEY, user.userEntityRef);
  } catch {
    /* storage unavailable: the user picks again after a reload */
  }

  return new DevUserIdentity(session, discoveryApi, user.userEntityRef);
};
