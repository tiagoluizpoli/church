import { RulesAccess } from '@lunalabs/permissions';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, renderHook, waitFor } from '@testing-library/react';
import { createElement, memo } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  CallerCapabilitiesScopeProvider,
  useCallerCapabilitiesScope,
} from '@/shared/components/caller-capabilities-scope';
import {
  TimezoneProvider,
  useTimezoneContext,
} from '@/shared/components/timezone-provider';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import { callerCapabilitiesApi } from '@/utils/api-instances';

vi.mock('@/utils/api-instances', () => ({
  callerCapabilitiesApi: {
    getCallerCapabilities: vi.fn(),
  },
}));

const mockedGetCallerCapabilities = vi.mocked(
  callerCapabilitiesApi.getCallerCapabilities,
);

function renderCallerCapabilities() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useCallerCapabilities(), {
    wrapper: ({ children }) =>
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          CallerCapabilitiesScopeProvider,
          {
            churchId: '11111111-1111-4111-8111-111111111111',
            userId: 'user-id',
          },
          children,
        ),
      ),
  });
}

const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_CHURCH_ID = '22222222-2222-4222-8222-222222222222';

describe('useCallerCapabilities', () => {
  it('assumes every capability false while the query is still resolving', () => {
    mockedGetCallerCapabilities.mockReturnValue(new Promise(() => {}));

    const { result } = renderCallerCapabilities();

    expect(result.current).toEqual({
      isChurchAdmin: false,
      leadsMinistries: false,
      hasVolunteerMembership: false,
      ledMinistryIds: [],
      isResolving: true,
      isError: false,
      retry: expect.any(Function),
      access: expect.any(RulesAccess),
      rulesKey: expect.any(String),
    });
  });

  it('exposes the server projection once resolved', async () => {
    mockedGetCallerCapabilities.mockResolvedValue({
      churchId: CHURCH_ID,
      isChurchAdmin: true,
      ledMinistries: [{ ministryId: 'm1', name: 'Louvor' }],
      hasVolunteerMembership: true,
      rules: { version: 1, scopeId: CHURCH_ID, held: [], own: [] },
    });

    const { result } = renderCallerCapabilities();

    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(result.current).toEqual({
      isChurchAdmin: true,
      leadsMinistries: true,
      hasVolunteerMembership: true,
      ledMinistryIds: ['m1'],
      isResolving: false,
      isError: false,
      retry: expect.any(Function),
      access: expect.any(RulesAccess),
      rulesKey: expect.any(String),
    });
  });

  it('reports no ledMinistries as leadsMinistries false', async () => {
    mockedGetCallerCapabilities.mockResolvedValue({
      churchId: CHURCH_ID,
      isChurchAdmin: false,
      ledMinistries: [],
      hasVolunteerMembership: false,
      rules: { version: 1, scopeId: CHURCH_ID, held: [], own: [] },
    });

    const { result } = renderCallerCapabilities();

    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(result.current.leadsMinistries).toBe(false);
  });

  it('fails closed and reports the error when the capability query fails', async () => {
    mockedGetCallerCapabilities.mockRejectedValue(new Error('Unavailable'));

    const { result } = renderCallerCapabilities();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current).toEqual({
      isChurchAdmin: false,
      leadsMinistries: false,
      hasVolunteerMembership: false,
      ledMinistryIds: [],
      isResolving: false,
      isError: true,
      retry: expect.any(Function),
      access: expect.any(RulesAccess),
      rulesKey: expect.any(String),
    });
  });

  it('retry re-reads the projection and recovers', async () => {
    mockedGetCallerCapabilities.mockRejectedValueOnce(new Error('Unavailable'));
    mockedGetCallerCapabilities.mockResolvedValueOnce({
      churchId: CHURCH_ID,
      isChurchAdmin: true,
      ledMinistries: [],
      hasVolunteerMembership: false,
      rules: { version: 1, scopeId: CHURCH_ID, held: [], own: [] },
    });

    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isError).toBe(true));
    result.current.retry();

    await waitFor(() => expect(result.current.isChurchAdmin).toBe(true));
    expect(result.current.isError).toBe(false);
  });

  it('keeps the known capabilities when a background re-read fails', async () => {
    mockedGetCallerCapabilities.mockResolvedValueOnce({
      churchId: CHURCH_ID,
      isChurchAdmin: true,
      ledMinistries: [],
      hasVolunteerMembership: false,
      rules: { version: 1, scopeId: CHURCH_ID, held: [], own: [] },
    });
    mockedGetCallerCapabilities.mockRejectedValueOnce(new Error('Unavailable'));

    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isChurchAdmin).toBe(true));
    result.current.retry();

    await waitFor(() =>
      expect(mockedGetCallerCapabilities).toHaveBeenCalledTimes(2),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.isChurchAdmin).toBe(true);
    expect(result.current.isError).toBe(false);
  });

  it('fails closed when the projection belongs to another Church', async () => {
    mockedGetCallerCapabilities.mockResolvedValue({
      churchId: 'other-church',
      isChurchAdmin: true,
      ledMinistries: [],
      hasVolunteerMembership: true,
      rules: { version: 1, scopeId: 'other-church', held: [], own: [] },
    });

    const { result } = renderCallerCapabilities();

    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(result.current.isChurchAdmin).toBe(false);
    expect(result.current.hasVolunteerMembership).toBe(false);
    expect(result.current.isError).toBe(true);
  });
});

it('updates context consumers only when their identity or timezone changes', () => {
  const consumer = vi.fn();
  const Consumer = memo(() => {
    consumer(useCallerCapabilitiesScope(), useTimezoneContext());
    return null;
  });
  const tree = (userId: string, churchId: string, churchTimezone: string) =>
    createElement(
      CallerCapabilitiesScopeProvider,
      { userId, churchId },
      createElement(TimezoneProvider, {
        churchTimezone,
        children: createElement(Consumer),
      }),
    );
  const { rerender } = render(tree('user-1', 'church-1', 'UTC'));
  expect(consumer).toHaveBeenCalledTimes(1);
  rerender(tree('user-1', 'church-1', 'UTC'));
  expect(consumer).toHaveBeenCalledTimes(1);
  rerender(tree('user-2', 'church-1', 'UTC'));
  expect(consumer).toHaveBeenCalledTimes(2);
  expect(consumer).toHaveBeenLastCalledWith(
    { userId: 'user-2', churchId: 'church-1' },
    { churchTimezone: 'UTC' },
  );
  rerender(tree('user-2', 'church-2', 'America/Sao_Paulo'));
  expect(consumer).toHaveBeenCalledTimes(3);
  expect(consumer).toHaveBeenLastCalledWith(
    { userId: 'user-2', churchId: 'church-2' },
    { churchTimezone: 'America/Sao_Paulo' },
  );
});

describe('the access from the rules: missing or unreadable rules hide', () => {
  /** What a menu, a page gate and a record question would show. */
  const shows = (result: {
    current: ReturnType<typeof useCallerCapabilities>;
  }) => {
    const { access } = result.current;
    return {
      menu: access.heldAnywhere({ permission: 'core:church-settings.view' }),
      own: access.heldAnywhere({ permission: 'scheduling:own-schedule.view' }),
      record: access.can({
        permission: 'core:ministries.change',
        record: { churchId: CHURCH_ID },
      }),
    };
  };
  const HIDDEN = { menu: null, own: null, record: false };
  const adminWhoServes = () =>
    callerCapabilitiesFixture({
      churchId: CHURCH_ID,
      isChurchAdmin: true,
      hasVolunteerMembership: true,
    });

  it('shows what readable rules of this Church hold', async () => {
    mockedGetCallerCapabilities.mockResolvedValue(adminWhoServes());
    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(shows(result)).toEqual({
      menu: 'somewhere',
      own: 'somewhere',
      record: true,
    });
  });

  it('hides everything while the answer loads', () => {
    mockedGetCallerCapabilities.mockReturnValue(new Promise(() => {}));
    const { result } = renderCallerCapabilities();
    expect(result.current.isResolving).toBe(true);
    expect(shows(result)).toEqual(HIDDEN);
  });

  it('hides everything when the read fails', async () => {
    mockedGetCallerCapabilities.mockRejectedValue(new Error('Unavailable'));
    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(shows(result)).toEqual(HIDDEN);
  });

  it("hides everything when the answer is another Church's", async () => {
    const answer = adminWhoServes();
    mockedGetCallerCapabilities.mockResolvedValue({
      ...answer,
      churchId: OTHER_CHURCH_ID,
      rules: { ...answer.rules, scopeId: OTHER_CHURCH_ID },
    });
    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(shows(result)).toEqual(HIDDEN);
  });

  it('hides everything when only the rules are made for another Church', async () => {
    const answer = adminWhoServes();
    mockedGetCallerCapabilities.mockResolvedValue({
      ...answer,
      rules: { ...answer.rules, scopeId: OTHER_CHURCH_ID },
    });
    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(shows(result)).toEqual(HIDDEN);
  });

  it('hides what asks a permission the rules hold only under an unknown name', async () => {
    mockedGetCallerCapabilities.mockResolvedValue({
      ...adminWhoServes(),
      rules: {
        version: 1,
        scopeId: CHURCH_ID,
        held: [
          { permission: 'manage', conditions: [{ churchId: CHURCH_ID }] },
          {
            permission: 'core:church-settings.views',
            conditions: [{ churchId: CHURCH_ID }],
          },
          {
            permission: 'core:ministries.changes',
            conditions: [{ churchId: CHURCH_ID }],
          },
        ] as never,
        own: ['scheduling:own-schedules.view', 'manage'] as never,
      },
    });
    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(shows(result)).toEqual(HIDDEN);
  });

  it('hides everything, with an empty cache key, when the answer has no rules', async () => {
    const { rules: _rules, ...withoutRules } = adminWhoServes();
    mockedGetCallerCapabilities.mockResolvedValue(withoutRules as never);
    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(shows(result)).toEqual(HIDDEN);
    expect(result.current.rulesKey).toBe('');
  });

  it('hides what asks a permission whose only condition is malformed', async () => {
    mockedGetCallerCapabilities.mockResolvedValue({
      ...adminWhoServes(),
      rules: {
        version: 1,
        scopeId: CHURCH_ID,
        held: [
          { permission: 'core:church-settings.view', conditions: [{}] },
          {
            permission: 'core:ministries.change',
            conditions: [{ churchId: { ['$ne']: 'nobody' } }],
          },
        ] as never,
        own: [],
      },
    });
    const { result } = renderCallerCapabilities();
    await waitFor(() => expect(result.current.isResolving).toBe(false));
    expect(shows(result)).toEqual(HIDDEN);
  });
});
