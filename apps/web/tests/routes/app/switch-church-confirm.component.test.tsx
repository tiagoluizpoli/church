import { m } from '@church/i18n/messages';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import {
  activeChurchApiMock,
  resolvedActiveChurchStatus,
} from '@/tests/setup/active-church';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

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
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  adminApi: {
    // The server always answers with counts and the next suggestion.
    listCycles: async (...args: unknown[]) => ({
      counts: { draft: 0, sent: 0, past: 0 },
      pastMatching: 0,
      currentCycleId: null,
      next: { startDate: '2027-01-01', endDate: '2027-01-31', isDue: false },
      ...(await listCycles(...args)),
    }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

const CHURCHES = [
  {
    churchId: 'church-a',
    name: 'Igreja Central',
    timezone: 'America/Sao_Paulo',
    accessLevel: 'admin' as const,
    availableAreas: ['dashboard', 'scheduling'] as const,
    lastOpenedAt: null,
  },
  {
    churchId: 'church-b',
    name: 'Comunidade Esperança',
    timezone: 'UTC',
    accessLevel: 'member' as const,
    availableAreas: ['dashboard', 'scheduling'] as const,
    lastOpenedAt: null,
  },
];

function renderConfirm(initialPath: string) {
  return renderRoute({ initialPath });
}

describe('switch-church-confirm route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({
      data: {
        user: { id: 'u1' },
        session: { activeOrganizationId: 'church-a' },
      },
    });
    listActiveChurchOptions.mockResolvedValue({ churches: CHURCHES });
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-a' }),
    );
    listCycles.mockResolvedValue({ cycles: [] });
  });

  it('shows a skeleton on first load, then keeps the content during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    listActiveChurchOptions.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles',
    );

    const busy = await screen.findByLabelText(m.switch_church_loading());
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    listActiveChurchOptions.mockReturnValue(new Promise(() => undefined));
    release({ churches: CHURCHES });
    expect(await screen.findByText(m.switch_church_title())).toBeVisible();
    expect(screen.queryByLabelText(m.switch_church_loading())).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(listActiveChurchOptions).toHaveBeenCalledTimes(2),
    );
    expect(screen.getByText(m.switch_church_title())).toBeVisible();
    expect(screen.queryByLabelText(m.switch_church_loading())).toBeNull();
  });

  it('names the current and target Church before switching', async () => {
    renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles',
    );

    expect(await screen.findByText(m.switch_church_title())).toBeVisible();
    expect(
      screen.getByText(
        m.switch_church_currently_in({
          currentChurchName: 'Igreja Central',
          targetChurchName: 'Comunidade Esperança',
        }),
      ),
    ).toBeVisible();
  });

  it('switches to the target Church and lands on the exact requested destination on confirm', async () => {
    const user = userEvent.setup();
    selectActiveChurch.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );

    renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles',
    );

    await screen.findByText(m.switch_church_title());
    await user.click(
      screen.getByRole('button', {
        name: m.switch_church_switch({ churchName: 'Comunidade Esperança' }),
      }),
    );

    await waitFor(() => {
      expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-b' });
    });
    // The app reloads into the target Church; until it does, the opening screen covers it.
    expect(
      screen.getByText(
        m.church_opening({ churchName: 'Comunidade Esperança' }),
      ),
    ).toBeVisible();
    await waitFor(() => {
      expect(reloadInto).toHaveBeenCalledWith({ destination: '/app/cycles' });
    });
  });

  it('falls back to the dashboard, not the resource route, when the exact destination carries a Church-owned resource id', async () => {
    // Deliberate: switchActiveChurch reuses the shared preserve-or-fallback
    // route policy from #78 (active-church-switch.ts), same as the manual
    // switcher. A resource-scoped path (e.g. a specific Cycle id)
    // always falls back — the id belonged to the *former* Church's data,
    // so it isn't safe to replay verbatim under the new one.
    const user = userEvent.setup();
    selectActiveChurch.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );

    renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles%2Fcycle-1',
    );

    await screen.findByText(m.switch_church_title());
    await user.click(
      screen.getByRole('button', {
        name: m.switch_church_switch({ churchName: 'Comunidade Esperança' }),
      }),
    );

    await waitFor(() => {
      expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-b' });
    });
    await waitFor(() => {
      expect(reloadInto).toHaveBeenCalledWith({ destination: '/app' });
    });
  });

  it('keeps the current Active Church and shows the failure when saving the switch fails, then succeeds on retry', async () => {
    const user = userEvent.setup();
    selectActiveChurch.mockRejectedValueOnce(
      new Error('Internal Server Error'),
    );

    const { router } = renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles',
    );

    await screen.findByText(m.switch_church_title());
    const switchButton = screen.getByRole('button', {
      name: m.switch_church_switch({ churchName: 'Comunidade Esperança' }),
    });
    await user.click(switchButton);

    expect(
      await screen.findByText(m.switch_church_switch_error()),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/app/switch-church-confirm');
    expect(
      screen.getByText(
        m.switch_church_currently_in({
          currentChurchName: 'Igreja Central',
          targetChurchName: 'Comunidade Esperança',
        }),
      ),
    ).toBeVisible();
    expect(listCycles).not.toHaveBeenCalled();

    selectActiveChurch.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-b' }),
    );
    // The opening screen stood in for the card while the first try ran, so
    // the button is a new element now.
    await user.click(
      screen.getByRole('button', {
        name: m.switch_church_switch({ churchName: 'Comunidade Esperança' }),
      }),
    );

    await waitFor(() => {
      expect(reloadInto).toHaveBeenCalledWith({ destination: '/app/cycles' });
    });
    expect(selectActiveChurch).toHaveBeenCalledTimes(2);
  });

  it('keeps the current Active Church and returns to the dashboard on cancel', async () => {
    const user = userEvent.setup();

    const { router } = renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles',
    );

    await screen.findByText(m.switch_church_title());
    await user.click(
      screen.getByRole('button', {
        name: m.switch_church_stay({ churchName: 'Igreja Central' }),
      }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(selectActiveChurch).not.toHaveBeenCalled();
  });

  it('falls back to a generic access-denied dashboard redirect when the target Membership no longer exists', async () => {
    listActiveChurchOptions.mockResolvedValue({
      churches: [CHURCHES[0]],
    });

    const { router } = renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles',
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(router.state.location.search).toEqual({});
    expect(leaveHomeNotice).toHaveBeenCalledWith({ accessDenied: true });
  });

  it('opens the page without asking when the link is for the Church already active', async () => {
    const { router } = renderConfirm(
      '/app/switch-church-confirm?target=church-a&redirect=%2Fapp%2Fcycles',
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/cycles');
    });
    expect(screen.queryByText(m.switch_church_title())).toBeNull();
    expect(selectActiveChurch).not.toHaveBeenCalled();
  });

  it('shows an error message when the Church list fails to load', async () => {
    listActiveChurchOptions.mockRejectedValue(new Error('network error'));

    renderConfirm(
      '/app/switch-church-confirm?target=church-b&redirect=%2Fapp%2Fcycles',
    );

    expect(
      await screen.findByText(m.switch_church_load_error()),
    ).toBeInTheDocument();
    expect(selectActiveChurch).not.toHaveBeenCalled();
  });
});
