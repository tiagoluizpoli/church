import { m } from '@church/i18n/messages';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GetCallerCapabilities200 } from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  callerCapabilitiesApi: {
    getCallerCapabilities: (...args: unknown[]) =>
      getCallerCapabilities(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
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

function signInAs(capabilities: GetCallerCapabilities200) {
  getCallerCapabilities.mockResolvedValue(capabilities);
}

describe('coming-soon placeholder routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses /ministries to a Volunteer with the no-access state', async () => {
    signInAs(callerCapabilitiesFixture({ hasVolunteerMembership: true }));

    renderRoute({ initialPath: '/app/ministries', churchTimezone: 'UTC' });

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(screen.queryByText(m.shell_coming_soon())).not.toBeInTheDocument();
  });

  it('tells a Church Member without a Volunteer membership they do not serve yet', async () => {
    signInAs(callerCapabilitiesFixture());

    renderRoute({ initialPath: '/app/my-schedule', churchTimezone: 'UTC' });

    expect(await screen.findByText(m.shell_not_serving())).toBeVisible();
    expect(screen.queryByText(m.shell_coming_soon())).not.toBeInTheDocument();
  });

  it('shows neither refusal while the capabilities load', async () => {
    getCallerCapabilities.mockReturnValue(new Promise(() => {}));

    renderRoute({ initialPath: '/app/ministries', churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('status', { name: m.shell_route_loading() }),
    ).toBeVisible();
    expect(screen.queryByText(m.shell_no_access())).not.toBeInTheDocument();
    expect(screen.queryByText(m.shell_not_serving())).not.toBeInTheDocument();
  });

  it('sends the removed /app/invitations to not-found while the recipient invitation routes still resolve', async () => {
    signInAs(callerCapabilitiesFixture({ isChurchAdmin: true }));
    const { router } = renderRoute({
      initialPath: '/app/invitations',
      churchTimezone: 'UTC',
    });

    expect(
      await screen.findByRole('heading', { name: m.shell_not_found_title() }),
    ).toBeVisible();
    const routeIds = (path: string) =>
      router.matchRoutes(path).map((r) => r.routeId);
    expect(routeIds('/invitations/church/abc')).toContain(
      '/invitations/church/$invitationId',
    );
    expect(routeIds('/app/invitations/ministry/abc')).toContain(
      '/app/invitations/ministry/$invitationId',
    );
    expect(routeIds('/app/invitations/church/abc/review')).toContain(
      '/app/invitations/church/$invitationId/review',
    );
  });
});
