import { m } from '@church/i18n/messages';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import { activeChurchApiMock } from '@/tests/setup/active-church';
import { callerCapabilitiesApiMock } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

// Home (`/`) is the common entry: it renders the existing dashboard content
// in place and defers Church resolution to the shared entry gate.

const getSession = vi.fn();
const toastWarning = vi.hoisted(() => vi.fn());
const toastSuccess = vi.hoisted(() => vi.fn());
const toastInfo = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({
  toast: {
    warning: toastWarning,
    info: toastInfo,
    success: toastSuccess,
    error: vi.fn(),
  },
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: vi.fn(),
    // Home greets the signed-in person by first name.
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  callerCapabilitiesApi: (await import('@/tests/setup/caller-capabilities'))
    .callerCapabilitiesApiMock,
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

describe('_active-church index route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({
      data: { user: { id: 'u1', name: 'Any Caller' }, session: {} },
    });
    callerCapabilitiesApiMock.getCallerCapabilities.mockReturnValue(
      new Promise(() => {}),
    );
  });

  it('renders Home at "/" without cycling through /dashboard', async () => {
    const { router } = renderRoute({
      initialPath: '/app',
      churchTimezone: 'UTC',
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: /, Any$/ }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/app');
  });

  it('sends a caller who must choose a Church to /select-church', async () => {
    activeChurchApiMock.getActiveChurchStatus.mockResolvedValue({
      status: 'selection_required',
    });
    activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({
      churches: [],
    });

    const { router } = renderRoute({ initialPath: '/app' });

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/select-church'),
    );
  });

  it('sends a caller with no membership to /no-access', async () => {
    activeChurchApiMock.getActiveChurchStatus.mockResolvedValue({
      status: 'no_membership',
    });

    const { router } = renderRoute({ initialPath: '/app' });

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/no-access'),
    );
  });

  it('shows the Church-only warning left for Home as a banner', async () => {
    leaveHomeNotice({ joinedChurch: 'St. Peter', invitedMinistry: 'Youth' });
    renderRoute({ initialPath: '/app', churchTimezone: 'UTC' });

    expect(
      await screen.findByText(
        m.home_church_only_warning({
          churchName: 'St. Peter',
          ministryName: 'Youth',
        }),
      ),
    ).toBeVisible();
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('shows membership-removed and access-denied banners, not toasts', async () => {
    leaveHomeNotice({ removedFrom: 'Old Church', accessDenied: true });
    renderRoute({ initialPath: '/app', churchTimezone: 'UTC' });

    expect(
      await screen.findByText(
        m.no_access_removed_from({ churchName: 'Old Church' }),
      ),
    ).toBeVisible();
    expect(screen.getByText(m.switch_church_access_denied())).toBeVisible();
    expect(toastInfo).not.toHaveBeenCalled();
  });

  it('announces the Ministry just joined', async () => {
    leaveHomeNotice({ joinedMinistry: 'Care' });
    renderRoute({ initialPath: '/app', churchTimezone: 'UTC' });

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.ministry_invitation_joined_toast({ ministryName: 'Care' }),
      ),
    );
  });

  it('announces a declined Ministry Invitation', async () => {
    leaveHomeNotice({ invitationDeclined: true });
    renderRoute({ initialPath: '/app', churchTimezone: 'UTC' });

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.ministry_invitation_declined_toast(),
      ),
    );
  });

  it('shows a notice once: a reload does not bring it back', async () => {
    leaveHomeNotice({ removedFrom: 'Old Church' });
    const first = renderRoute({ initialPath: '/app', churchTimezone: 'UTC' });
    const removed = m.no_access_removed_from({ churchName: 'Old Church' });
    expect(await screen.findByText(removed)).toBeVisible();
    first.unmount();

    renderRoute({ initialPath: '/app', churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('heading', { level: 1, name: /, Any$/ }),
    ).toBeVisible();
    expect(screen.queryByText(removed)).not.toBeInTheDocument();
  });

  it('names no Church and shows no notice from a link', async () => {
    renderRoute({
      initialPath:
        '/app?removedFrom=Fake+Church&accessDenied=true&joinedMinistry=Fake',
      churchTimezone: 'UTC',
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: /, Any$/ }),
    ).toBeVisible();
    expect(screen.queryByText(/Fake/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(m.switch_church_access_denied()),
    ).not.toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});
