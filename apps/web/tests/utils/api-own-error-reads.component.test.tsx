import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePeopleCounts } from '@/features/core/home/components/summary-widgets';
import { useUnreadNotifications } from '@/features/core/notifications/hooks/use-unread-notifications';
import {
  usePeopleList,
  usePerson,
} from '@/features/core/people/people-queries';
import { usePendingChecks } from '@/features/scheduling/components/home/my-serving-section';
import { prepareParticipationQuery } from '@/features/scheduling/components/prepare/prepare-participation-query';
import { useCycleBuilder } from '@/features/scheduling/hooks/use-cycle-builder';
import {
  useSchedule,
  useScheduleList,
} from '@/features/scheduling/hooks/use-schedule';
import { useChurchSettings } from '@/shared/church-settings/church-settings-read';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import {
  useEventGroups,
  useMinistryList,
} from '@/shared/queries/ministry-queries';
import { useMinistryRoles } from '@/shared/queries/role-queries';
import { mswServer } from '@/tests/setup/msw';
import { createQueryClient } from '@/utils/api';
import { apiClient } from '@/utils/api-client';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const SCOPE = { churchId: 'church-1', userId: 'user-1' };

interface Read {
  name: string;
  useRead: () => { isError: boolean };
}

/** Reads whose screen renders its own error, inline no-access or redirect. */
const OWN_ERROR_READS: Read[] = [
  { name: 'Igreja settings', useRead: () => useChurchSettings() },
  {
    name: 'Home people counts',
    useRead: () => usePeopleCounts(SCOPE),
  },
  {
    name: 'Home pending checks',
    useRead: () => usePendingChecks(SCOPE).query,
  },
  {
    name: 'Ministry options',
    useRead: () => useMinistryList({ enabled: true }),
  },
  { name: 'Event groups', useRead: () => useEventGroups({ ministryId: 'm1' }) },
  {
    name: 'Ministry roles',
    useRead: () => useMinistryRoles({ ministryId: 'm1' }),
  },
  {
    name: 'Bell unread count',
    useRead: () => useUnreadNotifications(SCOPE),
  },
  { name: 'People list', useRead: () => usePeopleList({ filters: {} }) },
  { name: 'Person', useRead: () => usePerson({ memberId: 'p1' }) },
  {
    name: 'Schedule list',
    useRead: () => useScheduleList({ filters: {} }),
  },
  {
    name: 'Schedule',
    useRead: () => useSchedule({ ministryId: 'm1', cycleId: 'c1' }),
  },
  {
    name: 'Schedule participation',
    useRead: () => {
      const { filtered: _filtered, ...options } = prepareParticipationQuery({
        ministryId: 'm1',
        cycleId: 'c1',
        search: {},
      });
      return useQuery(options);
    },
  },
  {
    name: 'Board',
    useRead: () => useCycleBuilder({ cycleId: 'c1', ministryId: 'm1' }).query,
  },
  { name: 'Caller capabilities', useRead: () => useCallerCapabilities() },
];

function renderRead({ useRead }: Read) {
  const client = createQueryClient();
  // Keep the app's error policy, without waiting on server-error retries.
  client.setDefaultOptions({ queries: { retry: false } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <CallerCapabilitiesScopeProvider {...SCOPE}>
        {children}
      </CallerCapabilitiesScopeProvider>
    </QueryClientProvider>
  );
  return renderHook(useRead, { wrapper });
}

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
});

describe.each([500, 403])('a read answered %i', (status) => {
  beforeEach(() => {
    mswServer.use(
      http.all('*', () =>
        HttpResponse.json(
          { error: 'REFUSED', message: 'Recusado.' },
          { status },
        ),
      ),
    );
  });

  it.each(
    OWN_ERROR_READS,
  )('shows only its screen error for $name, no pop-up', async (read) => {
    const { result } = renderRead(read);

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('still gets the pop-up when its screen renders no error', async () => {
    const { result } = renderRead({
      name: 'plain read',
      useRead: () =>
        useQuery({
          queryKey: ['plain'],
          queryFn: () => apiClient({ url: '/api/v1/plain', method: 'GET' }),
        }),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});
