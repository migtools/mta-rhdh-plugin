import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { configApiRef, identityApiRef } from '@backstage/core-plugin-api';
import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { usePersonaRole } from './usePersonaRole';

function makeWrapper(
  ownershipEntityRefs: string[],
  configData?: {
    mta?: { groups?: { architect?: string; developer?: string } };
  },
) {
  const identityApi = mockApis.identity({
    userEntityRef: 'user:default/test-user',
    ownershipEntityRefs,
  });
  if (configData) {
    return ({ children }: { children: ReactNode }) => (
      <TestApiProvider
        apis={[
          [identityApiRef, identityApi],
          [configApiRef, mockApis.config({ data: configData })],
        ]}
      >
        {children}
      </TestApiProvider>
    );
  }
  return ({ children }: { children: ReactNode }) => (
    <TestApiProvider apis={[[identityApiRef, identityApi]]}>
      {children}
    </TestApiProvider>
  );
}

describe('usePersonaRole', () => {
  it('uses default groups when mta.groups is not configured', async () => {
    const { result: arch } = renderHook(() => usePersonaRole(), {
      wrapper: makeWrapper(['group:default/mta-architects']),
    });
    await waitFor(() => expect(arch.current.loading).toBe(false));
    expect(arch.current.role).toBe('architect');

    const { result: dev } = renderHook(() => usePersonaRole(), {
      wrapper: makeWrapper(['group:default/mta-developers']),
    });
    await waitFor(() => expect(dev.current.loading).toBe(false));
    expect(dev.current.role).toBe('developer');
  });

  it('derives architect and developer roles from configured mta.groups', async () => {
    const config = {
      mta: {
        groups: {
          architect: 'group:platform/migration-leads',
          developer: 'migration-devs',
        },
      },
    };

    const { result: arch } = renderHook(() => usePersonaRole(), {
      wrapper: makeWrapper(['group:platform/migration-leads'], config),
    });
    await waitFor(() => expect(arch.current.loading).toBe(false));
    expect(arch.current.role).toBe('architect');

    const { result: dev } = renderHook(() => usePersonaRole(), {
      wrapper: makeWrapper(['group:default/migration-devs'], config),
    });
    await waitFor(() => expect(dev.current.loading).toBe(false));
    expect(dev.current.role).toBe('developer');

    // Old default group no longer matches when overridden in config.
    const { result: oldDefault } = renderHook(() => usePersonaRole(), {
      wrapper: makeWrapper(['group:default/mta-architects'], config),
    });
    await waitFor(() => expect(oldDefault.current.loading).toBe(false));
    expect(oldDefault.current.role).toBe('unknown');
  });

  it('prefers architect over developer when the user belongs to both', async () => {
    const { result } = renderHook(() => usePersonaRole(), {
      wrapper: makeWrapper([
        'group:default/mta-developers',
        'group:default/mta-architects',
      ]),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.role).toBe('architect');
  });

  it('returns unknown when identity resolution fails', async () => {
    const failingIdentity = {
      getBackstageIdentity: jest.fn().mockRejectedValue(new Error('offline')),
      getCredentials: jest.fn(),
      getProfileInfo: jest.fn(),
      signOut: jest.fn(),
    };
    const { result } = renderHook(() => usePersonaRole(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <TestApiProvider apis={[[identityApiRef, failingIdentity]]}>
          {children}
        </TestApiProvider>
      ),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.role).toBe('unknown');
  });
});
