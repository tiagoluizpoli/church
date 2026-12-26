import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useBoardAccess } from '@/features/scheduling/hooks/use-board-access';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';
import {
  callerCapabilitiesApiMock,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';

vi.mock('@/utils/api-instances', async () => ({
  callerCapabilitiesApi: (await import('@/tests/setup/caller-capabilities'))
    .callerCapabilitiesApiMock,
}));

async function renderBoardAccess(schedulingLocked: boolean) {
  callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ ledMinistries: 1, schedulingLocked }),
  );
  const client = new QueryClient();
  const { result } = renderHook(
    () => useBoardAccess({ ministryId: 'ministry-1' }),
    {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(
          QueryClientProvider,
          { client },
          createElement(
            CallerCapabilitiesScopeProvider,
            { churchId: DEFAULT_CHURCH_ID, userId: 'user-1' },
            children,
          ),
        ),
    },
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
  return result;
}

describe('useBoardAccess', () => {
  it('lets a leader change the board', async () => {
    const result = await renderBoardAccess(false);
    await waitFor(() =>
      expect(result.current).toEqual({
        changesSchedule: true,
        changesAvailability: true,
        resolvesSwaps: true,
      }),
    );
  });

  it('changes nothing while the Module is locked', async () => {
    const result = await renderBoardAccess(true);
    expect(result.current).toEqual({
      changesSchedule: false,
      changesAvailability: false,
      resolvesSwaps: false,
    });
  });
});
