import { m } from '@church/i18n/messages';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatInstantOf } from '@/shared/utils/church-time';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import {
  activeChurchApiMock,
  resolvedActiveChurchStatus,
} from '@/tests/setup/active-church';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

/**
 * 12:00 UTC — 09:00 in São Paulo, 21:00 in Tokyo, and already 5 Jan 01:00 in
 * Pacific/Auckland, the ambient zone `vitest.config.ts` pins for this suite.
 */
const PROBE_INSTANT = '2027-01-04T12:00:00.000Z';

const getSession = vi.fn();
const { getActiveChurchStatus, listActiveChurchOptions, selectActiveChurch } =
  activeChurchApiMock;
const listCycles = vi.fn();

const reloadInto = vi.hoisted(() => vi.fn());
// Home's notice travels outside the URL; the test reads what was left for it.
vi.mock('@/shared/utils/home-notice', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/shared/utils/home-notice')>();
  return { ...actual, leaveHomeNotice: vi.fn(actual.leaveHomeNotice) };
});

vi.mock('@/shared/utils/reload-into', () => ({ reloadInto }));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: vi.fn(),
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    // The server always answers with counts and the next suggestion.
    listCycles: async (...args: unknown[]) => ({
      counts: { draft: 0, open: 0, past: 0 },
      pastMatching: 0,
      currentCycleId: null,
      next: { startDate: '2027-01-01', endDate: '2027-01-31', isDue: false },
      ...(await listCycles(...args)),
    }),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

// The shell sits under the layout's TimezoneProvider like every real
// consumer, so it doubles as a probe rendering an actual time through it.
vi.mock('@/components/app-shell', async () => {
  const { useTimezone } = await import('@/shared/hooks/use-timezone');
  function AppShellProbe({ children }: ChildrenProps) {
    return (
      <>
        <span data-testid="church-time">
          {formatInstantOf({
            value: PROBE_INSTANT,
            timeZone: useTimezone().churchTimezone,
          })}
        </span>
        {children}
      </>
    );
  }
  return { AppShell: AppShellProbe };
});

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

function renderCycles() {
  return renderRoute({ initialPath: '/app/cycles' });
}

describe('the Active Church guard (_active-church)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listActiveChurchOptions.mockResolvedValue({ churches: [] });
  });

  describe('Church Timezone (#150)', () => {
    beforeEach(() => {
      getSession.mockResolvedValue({
        data: {
          user: { id: 'u1' },
          session: { activeOrganizationId: 'church-1' },
        },
      });
      listCycles.mockResolvedValue({ cycles: [] });
    });

    it("renders times in the Active Church's zone, not the ambient one", async () => {
      // Guards the premise: were the ambient zone São Paulo, this test could
      // pass without the Church Timezone ever being applied.
      const ambientTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      expect(
        formatInstantOf({ value: PROBE_INSTANT, timeZone: ambientTimezone }),
      ).not.toBe('04/01/2027 09:00');
      // Seeded through the route-render helper: the zone reaches the layout's
      // TimezoneProvider only via the entry gate, as in the real app.
      renderRoute({
        initialPath: '/app/cycles',
        churchTimezone: 'America/Sao_Paulo',
      });

      expect(await screen.findByTestId('church-time')).toHaveTextContent(
        '04/01/2027 09:00',
      );
    });

    it('renders times in the new zone after switching to a Church elsewhere', async () => {
      const user = userEvent.setup();
      const tokyoStatus = resolvedActiveChurchStatus({
        churchId: 'church-2',
        timezone: 'Asia/Tokyo',
      });
      getActiveChurchStatus.mockResolvedValue(
        resolvedActiveChurchStatus({
          churchId: 'church-1',
          timezone: 'America/Sao_Paulo',
        }),
      );
      listActiveChurchOptions.mockResolvedValue({
        churches: [
          {
            churchId: 'church-1',
            name: 'Igreja Central',
            timezone: 'America/Sao_Paulo',
            accessLevel: 'admin',
            isOwner: false,
            availableAreas: ['dashboard', 'scheduling'],
            lastOpenedAt: null,
          },
          {
            churchId: 'church-2',
            name: 'Tokyo Church',
            timezone: 'Asia/Tokyo',
            accessLevel: 'admin',
            isOwner: false,
            availableAreas: ['dashboard', 'scheduling'],
            lastOpenedAt: null,
          },
        ],
      });
      selectActiveChurch.mockImplementation(async () => {
        // The server records the switch on the session, so the entry gate
        // resolves the new Church from here on.
        getActiveChurchStatus.mockResolvedValue(tokyoStatus);
        return tokyoStatus;
      });

      const { router } = renderCycles();
      expect(await screen.findByTestId('church-time')).toHaveTextContent(
        '04/01/2027 09:00',
      );
      // A switch reloads the app into the destination; here the router
      // stands in for the browser's page load.
      reloadInto.mockImplementation(({ destination }) =>
        router.history.push(destination),
      );

      // A link into the other Church asks once, then switches for real.
      await act(() => router.history.push('/app/cycles?church=church-2'));
      await user.click(
        await screen.findByRole('button', {
          name: m.switch_church_switch({ churchName: 'Tokyo Church' }),
        }),
      );

      await waitFor(() => {
        expect(screen.getByTestId('church-time')).toHaveTextContent(
          '04/01/2027 21:00',
        );
      });
      expect(reloadInto).toHaveBeenCalledWith({ destination: '/app/cycles' });
      expect(router.state.location.pathname).toBe('/app/cycles');
    });

    it('fails the route instead of guessing a zone when a resolved status carries none', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      getActiveChurchStatus.mockResolvedValue({
        status: 'resolved',
        churchId: 'church-1',
      });

      const { router } = renderCycles();

      await waitFor(() => {
        const failed = router.state.matches.find(
          (match) => match.status === 'error',
        );
        expect(failed?.error).toHaveProperty(
          'message',
          'The Active Church status did not resolve with a Church Timezone',
        );
      });
      expect(screen.queryByTestId('church-time')).not.toBeInTheDocument();
      expect(listCycles).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });
  });

  it('mounts the shell when the entry gate resolves an Active Church', async () => {
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1' },
        session: { activeOrganizationId: 'church-1' },
      },
    });
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-1' }),
    );
    listCycles.mockResolvedValue({ cycles: [] });

    renderCycles();

    expect(await screen.findByText(m.cycles_filter_status())).toBeVisible();
  });

  it('sends the visitor to /no-access when no Church Membership resolves', async () => {
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1' },
        session: { activeOrganizationId: 'church-1' },
      },
    });
    getActiveChurchStatus.mockResolvedValue({ status: 'no_membership' });

    const { router } = renderCycles();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/no-access');
    });
    expect(listCycles).not.toHaveBeenCalled();
  });

  it('sends the visitor to /select-church when several Memberships exist and none is active', async () => {
    getSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { activeOrganizationId: null } },
    });
    getActiveChurchStatus.mockResolvedValue({ status: 'selection_required' });

    const { router } = renderCycles();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/select-church');
    });
    expect(listCycles).not.toHaveBeenCalled();
  });

  it('hands /select-church the page the visitor was opening, so choosing a Church lands there', async () => {
    getSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { activeOrganizationId: null } },
    });
    getActiveChurchStatus.mockResolvedValue({ status: 'selection_required' });

    const { router } = renderCycles();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/select-church');
    });
    expect(router.state.location.search).toMatchObject({
      redirect: '/app/cycles',
    });
  });

  it('forwards the former Church name to /select-church when the active Membership was removed and several remain', async () => {
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1' },
        session: { activeOrganizationId: 'church-1' },
      },
    });
    getActiveChurchStatus.mockResolvedValue({
      status: 'selection_required',
      membershipRemovedFrom: 'Old Church',
    });

    const { router } = renderCycles();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/select-church');
    });
    expect(router.state.location.search).toEqual({
      removedFrom: 'Old Church',
      redirect: '/app/cycles',
    });
  });

  it('forwards the former Church name to /no-access when the active Membership was removed and none remain', async () => {
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1' },
        session: { activeOrganizationId: 'church-1' },
      },
    });
    getActiveChurchStatus.mockResolvedValue({
      status: 'no_membership',
      membershipRemovedFrom: 'Old Church',
    });

    const { router } = renderCycles();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/no-access');
    });
    expect(router.state.location.search).toEqual({ removedFrom: 'Old Church' });
  });

  it('redirects to Home with the former Church name when the active Membership was removed but one remaining Church auto-selects silently', async () => {
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1' },
        session: { activeOrganizationId: 'church-1' },
      },
    });
    getActiveChurchStatus
      .mockResolvedValueOnce(
        resolvedActiveChurchStatus({
          churchId: 'church-2',
          membershipRemovedFrom: 'Old Church',
        }),
      )
      // The redirect to Home re-enters this same layout's beforeLoad —
      // by then the session's active organization is the newly auto-selected
      // Church, so the real endpoint would no longer report a removal.
      .mockResolvedValue(resolvedActiveChurchStatus({ churchId: 'church-2' }));

    const { router } = renderCycles();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(router.state.location.search).toEqual({});
    expect(leaveHomeNotice).toHaveBeenCalledWith({ removedFrom: 'Old Church' });
    expect(listCycles).not.toHaveBeenCalled();
  });

  it('mounts the shell when the session has no active organization yet but auto-selects silently', async () => {
    getSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { activeOrganizationId: null } },
    });
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-1' }),
    );
    listCycles.mockResolvedValue({ cycles: [] });

    renderCycles();

    expect(await screen.findByText(m.cycles_filter_status())).toBeVisible();
  });

  describe('cross-Church deep links', () => {
    function renderWithChurchParam(church: string) {
      return renderRoute({
        initialPath: `/app/cycles?church=${church}`,
      });
    }

    it('opens directly with no confirmation when the link targets the current Active Church', async () => {
      getSession.mockResolvedValue({
        data: {
          user: { id: 'u1' },
          session: { activeOrganizationId: 'church-1' },
        },
      });
      getActiveChurchStatus.mockResolvedValue(
        resolvedActiveChurchStatus({ churchId: 'church-1' }),
      );
      listCycles.mockResolvedValue({ cycles: [] });

      const { router } = renderWithChurchParam('church-1');

      expect(await screen.findByText(m.cycles_filter_status())).toBeVisible();
      expect(router.state.location.pathname).toBe('/app/cycles');
      expect(selectActiveChurch).not.toHaveBeenCalled();
    });

    it('shows one confirmation before switching when the link targets another Church the caller is a member of', async () => {
      getSession.mockResolvedValue({
        data: {
          user: { id: 'u1' },
          session: { activeOrganizationId: 'church-1' },
        },
      });
      getActiveChurchStatus.mockResolvedValue(
        resolvedActiveChurchStatus({ churchId: 'church-1' }),
      );
      listActiveChurchOptions.mockResolvedValue({
        churches: [
          { churchId: 'church-1', name: 'Igreja Central' },
          { churchId: 'church-2', name: 'Comunidade Esperança' },
        ],
      });

      const { router } = renderWithChurchParam('church-2');

      await waitFor(() => {
        expect(router.state.location.pathname).toBe(
          '/app/switch-church-confirm',
        );
      });
      expect(router.state.location.search).toEqual({
        target: 'church-2',
        redirect: '/app/cycles',
      });
      expect(listCycles).not.toHaveBeenCalled();
    });

    it('keeps an email link’s own query and hash through the question and past it', async () => {
      getSession.mockResolvedValue({
        data: {
          user: { id: 'u1' },
          session: { activeOrganizationId: 'church-1' },
        },
      });
      getActiveChurchStatus.mockResolvedValue(
        resolvedActiveChurchStatus({ churchId: 'church-1' }),
      );
      listActiveChurchOptions.mockResolvedValue({
        churches: [
          { churchId: 'church-1', name: 'Igreja Central' },
          { churchId: 'church-2', name: 'Comunidade Esperança' },
        ],
      });

      const { router } = renderRoute({
        initialPath:
          '/app/schedules?cycleId=c1&ministryIds=m1,m2&church=church-2#today',
      });

      await waitFor(() => {
        expect(router.state.location.pathname).toBe(
          '/app/switch-church-confirm',
        );
      });
      const { redirect } = router.state.location.search as { redirect: string };
      const destination = new URL(redirect, 'https://church.local');
      expect(destination.pathname).toBe('/app/schedules');
      expect([...destination.searchParams]).toEqual([
        ['cycleId', 'c1'],
        ['ministryIds', 'm1,m2'],
      ]);
      expect(destination.hash).toBe('#today');
    });

    it('auto-selects the target Church when no Active Church exists yet and the link is verified', async () => {
      getSession.mockResolvedValue({
        data: { user: { id: 'u1' }, session: { activeOrganizationId: null } },
      });
      getActiveChurchStatus.mockResolvedValue({
        status: 'selection_required',
      });
      listActiveChurchOptions.mockResolvedValue({
        churches: [
          { churchId: 'church-1', name: 'Igreja Central' },
          { churchId: 'church-2', name: 'Comunidade Esperança' },
        ],
      });
      selectActiveChurch.mockResolvedValue(
        resolvedActiveChurchStatus({ churchId: 'church-2' }),
      );
      listCycles.mockResolvedValue({ cycles: [] });

      const { router } = renderWithChurchParam('church-2');

      await waitFor(() => {
        expect(selectActiveChurch).toHaveBeenCalledWith({
          churchId: 'church-2',
        });
      });
      expect(await screen.findByText(m.cycles_filter_status())).toBeVisible();
      expect(router.state.location.pathname).toBe('/app/cycles');
    });

    it('falls back to the unresolved-status redirect when the auto-select does not resolve the target Church', async () => {
      getSession.mockResolvedValue({
        data: { user: { id: 'u1' }, session: { activeOrganizationId: null } },
      });
      getActiveChurchStatus.mockResolvedValue({
        status: 'selection_required',
      });
      listActiveChurchOptions.mockResolvedValue({
        churches: [
          { churchId: 'church-1', name: 'Igreja Central' },
          { churchId: 'church-2', name: 'Comunidade Esperança' },
        ],
      });
      selectActiveChurch.mockResolvedValue({ status: 'selection_required' });

      const { router } = renderWithChurchParam('church-2');

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/app/select-church');
      });
      expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-2' });
      expect(listCycles).not.toHaveBeenCalled();
    });

    it('fails the route instead of opening the target Church when saving the auto-select fails', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      getSession.mockResolvedValue({
        data: { user: { id: 'u1' }, session: { activeOrganizationId: null } },
      });
      getActiveChurchStatus.mockResolvedValue({
        status: 'selection_required',
      });
      listActiveChurchOptions.mockResolvedValue({
        churches: [
          { churchId: 'church-1', name: 'Igreja Central' },
          { churchId: 'church-2', name: 'Comunidade Esperança' },
        ],
      });
      const saveFailure = new Error('Request failed with status code 500');
      selectActiveChurch.mockRejectedValue(saveFailure);

      const { router } = renderWithChurchParam('church-2');

      await waitFor(() => {
        const failed = router.state.matches.find(
          (match) => match.status === 'error',
        );
        expect(failed?.error).toBe(saveFailure);
      });
      expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-2' });
      expect(screen.queryByTestId('church-time')).not.toBeInTheDocument();
      expect(listCycles).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('keeps the current Active Church and shows a generic access-denied when the caller has no Membership in the target Church', async () => {
      getSession.mockResolvedValue({
        data: {
          user: { id: 'u1' },
          session: { activeOrganizationId: 'church-1' },
        },
      });
      getActiveChurchStatus.mockResolvedValue(
        resolvedActiveChurchStatus({ churchId: 'church-1' }),
      );
      listActiveChurchOptions.mockResolvedValue({
        churches: [{ churchId: 'church-1', name: 'Igreja Central' }],
      });

      const { router } = renderWithChurchParam('church-9');

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/app');
      });
      expect(router.state.location.search).toEqual({});
      expect(leaveHomeNotice).toHaveBeenCalledWith({ accessDenied: true });
      expect(selectActiveChurch).not.toHaveBeenCalled();
      expect(listCycles).not.toHaveBeenCalled();
    });
  });
});
