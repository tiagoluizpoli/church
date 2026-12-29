import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolvedActiveChurchStatus } from '@/tests/setup/active-church';
import {
  callerCapabilitiesApiMock,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import { renderRoute } from '@/tests/setup/render-route';

interface SignOutOptions {
  fetchOptions: { onSuccess: () => void };
}

const PATH = '/app/invitations/church/invitation-1/review';

const getSession = vi.fn();
const signOut = vi.fn();
const getChurchInvitationReviewStatus = vi.fn();
const acceptChurchInvitation = vi.fn();
const declineChurchInvitation = vi.fn();
const getMinistryInvitationStatus = vi.fn();
const listActiveChurchOptions = vi.fn();
const selectActiveChurch = vi.fn();
const getActiveChurchStatus = vi.fn();
const getNotifications = vi.fn();

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    signOut: (...args: unknown[]) => signOut(...args),
    useSession: () => ({ isPending: false }),
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  callerCapabilitiesApi: (await import('@/tests/setup/caller-capabilities'))
    .callerCapabilitiesApiMock,
  notificationsApi: {
    getNotifications: (...args: unknown[]) => getNotifications(...args),
  },
  redemptionApi: {
    getChurchInvitationReviewStatus: (...args: unknown[]) =>
      getChurchInvitationReviewStatus(...args),
    acceptChurchInvitation: (...args: unknown[]) =>
      acceptChurchInvitation(...args),
    declineChurchInvitation: (...args: unknown[]) =>
      declineChurchInvitation(...args),
    getMinistryInvitationStatus: (...args: unknown[]) =>
      getMinistryInvitationStatus(...args),
  },
  activeChurchApi: {
    getActiveChurchStatus: (...args: unknown[]) =>
      getActiveChurchStatus(...args),
    listActiveChurchOptions: (...args: unknown[]) =>
      listActiveChurchOptions(...args),
    selectActiveChurch: (...args: unknown[]) => selectActiveChurch(...args),
  },
}));

const REDEEMABLE = {
  kind: 'redeemable' as const,
  churchName: 'St. Peter',
  email: 'bruno@example.test',
  churchAccessLevel: 'member' as const,
  expiresAt: '2099-01-01T00:00:00.000Z',
  inviterName: 'Pastor Paulo',
  reviewToken: 'token-1',
};

/** The server's refusal of an accept. */
function refusal(status: number, error: string): AxiosError {
  return new AxiosError(error, 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    data: { error, message: error },
  } as AxiosResponse);
}

const CHURCH_OPTION = {
  churchId: 'church-b',
  name: 'St. Peter',
  timezone: 'UTC',
  accessLevel: 'member' as const,
  isOwner: false,
  availableAreas: ['dashboard' as const],
  lastOpenedAt: null,
};

/** The Active Church shell: its name and reachable sections in the sidebar, the bell in both headers. */
async function expectChurchShell({ churchName }: { churchName: string }) {
  const sidebar = await screen.findByTestId('sidebar');
  expect(await within(sidebar).findByText(churchName)).toBeVisible();
  expect(
    await within(sidebar).findByRole('link', { name: m.nav_people() }),
  ).toBeVisible();
  expect(
    within(sidebar).getByRole('link', { name: m.nav_church_identity() }),
  ).toBeVisible();
  // One bell in the mobile header, one in the desktop header.
  expect(
    screen.getAllByRole('button', { name: m.notification_bell_label() }),
  ).toHaveLength(2);
}

async function setup() {
  const { default: userEvent } = await import('@testing-library/user-event');
  return { user: userEvent.setup(), ...renderRoute({ initialPath: PATH }) };
}

function clickAccept(user: Awaited<ReturnType<typeof setup>>['user']) {
  return screen
    .findByRole('button', { name: m.ministry_invitation_accept() })
    .then((button) => user.click(button));
}

describe('the signed-in Church Invitation review route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: {} },
    });
    getActiveChurchStatus.mockResolvedValue(resolvedActiveChurchStatus());
    callerCapabilitiesApiMock.getCallerCapabilities.mockReturnValue(
      new Promise(() => undefined),
    );
    getNotifications.mockReturnValue(new Promise(() => undefined));
  });

  it('has no inviter line when there is no name to give (#2063)', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue({
      ...REDEEMABLE,
      inviterName: null,
    });
    await setup();

    await screen.findByRole('button', { name: m.ministry_invitation_accept() });
    expect(
      screen.queryByText(m.ministry_invitation_inviter_label()),
    ).toBeNull();
  });

  it('shows a shared skeleton while loading', async () => {
    getChurchInvitationReviewStatus.mockReturnValue(new Promise(() => {}));
    renderRoute({ initialPath: PATH });

    const busy = await screen.findByLabelText(m.ministry_invitation_loading());
    expect(busy).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the Church, Church Access Level and expiry under the Church breadcrumb', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue({
      ...REDEEMABLE,
      churchAccessLevel: 'admin',
    });
    await setup();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: m.church_invitation_review_title({ churchName: 'St. Peter' }),
      }),
    ).toBeVisible();
    expect(screen.getByText(m.join_church_access_admin())).toBeVisible();
    // Who invited, in the centred column the Ministry invitation has (#2063).
    expect(
      screen.getByText('Pastor Paulo').closest('.max-w-xl'),
    ).not.toBeNull();
    expect(
      screen.getByText(m.ministry_invitation_inviter_label()),
    ).toBeVisible();
    expect(
      screen.getByText(m.church_invitation_review_expires_label()),
    ).toBeVisible();
    expect(screen.getByText(m.breadcrumb_church_invitation())).toBeVisible();
    expect(getChurchInvitationReviewStatus).toHaveBeenCalledWith(
      'invitation-1',
    );
  });

  it('gives a phone the touch size on Aceitar and Recusar', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: false,
          media: query,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    await setup();

    for (const name of [
      m.ministry_invitation_accept(),
      m.ministry_invitation_decline(),
    ]) {
      expect(await screen.findByRole('button', { name })).toHaveClass('h-11');
    }
    vi.restoreAllMocks();
  });

  it('with a resolved Active Church, shows that Church, the sections the caller can reach and the bell', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        { ...CHURCH_OPTION, churchId: 'church-1', name: 'Grace Chapel' },
      ],
    });
    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ isChurchAdmin: true }),
    );
    await setup();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: m.church_invitation_review_title({ churchName: 'St. Peter' }),
      }),
    ).toBeVisible();
    await expectChurchShell({ churchName: 'Grace Chapel' });
  });

  it('with no Active Church, shows the review as the full-screen card with no sidebar', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    getActiveChurchStatus.mockResolvedValue({ status: 'no_membership' });
    await setup();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: m.church_invitation_review_title({ churchName: 'St. Peter' }),
      }),
    ).toBeVisible();
    expect(screen.getByText(appConfig.appName)).toBeVisible();
    expect(screen.queryByRole('link', { name: m.nav_home() })).toBeNull();
    expect(
      screen.queryByRole('navigation', { name: m.shell_breadcrumb() }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: m.notification_bell_label() }),
    ).toBeNull();
  });

  it('on an unavailable status with a resolved Active Church, keeps that Church shell and offers no Entrar', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue({ kind: 'unavailable' });
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        { ...CHURCH_OPTION, churchId: 'church-1', name: 'Grace Chapel' },
      ],
    });
    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ isChurchAdmin: true }),
    );
    await setup();

    expect(
      await screen.findByText(
        m.ministry_invitation_unavailable_signed_in_description(),
      ),
    ).toBeVisible();
    await expectChurchShell({ churchName: 'Grace Chapel' });
    const page = screen.getByRole('main');
    expect(within(page).queryByRole('link', { name: 'Entrar' })).toBeNull();
    expect(within(page).queryByRole('button', { name: 'Entrar' })).toBeNull();
  });

  it('replaces itself with the Ministry review on paired', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue({
      kind: 'paired',
      ministryInvitationId: 'ministry-9',
    });
    getMinistryInvitationStatus.mockReturnValue(new Promise(() => {}));
    const { router } = await setup();

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/app/invitations/ministry/ministry-9',
      ),
    );
  });

  it('offers to continue for an already-accepted invitation', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue({
      kind: 'already-accepted',
      churchId: 'church-b',
    });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });
    selectActiveChurch.mockResolvedValue({ churchId: 'church-b' });
    const { user, router } = await setup();

    expect(
      await screen.findByText(m.ministry_invitation_already_accepted_title()),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', {
        name: m.ministry_invitation_continue_home(),
      }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-b' });
  });

  it('shows a wrong login only the masked email, with a Log out that returns here', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue({
      kind: 'identity-mismatch',
      maskedEmail: 'b***@example.test',
    });
    signOut.mockImplementation(({ fetchOptions }: SignOutOptions) => {
      getSession.mockResolvedValue({ data: null });
      fetchOptions.onSuccess();
    });
    const { user, router, container } = await setup();

    expect(
      await screen.findByText(
        m.ministry_invitation_wrong_login_description({
          maskedEmail: 'b***@example.test',
        }),
      ),
    ).toBeVisible();
    expect(container.textContent).not.toContain('bruno@');
    expect(
      screen.queryByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeNull();

    await user.click(
      screen.getByRole('button', { name: m.ministry_invitation_logout() }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toEqual({ redirect: PATH });
  });

  const statusFailure = (status: number) =>
    new AxiosError('failed', String(status), undefined, undefined, {
      status,
      data: {},
    } as never);

  it.each([
    ['a server error', statusFailure(500), m.common_generic_error()],
    [
      'too many requests',
      statusFailure(429),
      m.ministry_invitation_throttled_title(),
    ],
  ])('when the invitation cannot be read because of %s, offers to try again and never calls it unavailable', async (_label, error, title) => {
    getChurchInvitationReviewStatus.mockRejectedValue(error);
    const { user } = await setup();

    // After the page's one retry of a server error.
    expect(await screen.findByText(title, {}, { timeout: 5000 })).toBeVisible();
    expect(
      screen.queryByText(
        m.ministry_invitation_unavailable_signed_in_description(),
      ),
    ).toBeNull();

    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    await user.click(
      screen.getByRole('button', { name: m.ministry_invitation_retry() }),
    );
    expect(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    ).toBeEnabled();
  });

  const UNAVAILABLE_STATES = [
    {
      state: 'an unavailable status',
      arrange: () =>
        getChurchInvitationReviewStatus.mockResolvedValue({
          kind: 'unavailable',
        }),
    },
    {
      state: 'a refused status request',
      arrange: () =>
        getChurchInvitationReviewStatus.mockRejectedValue(statusFailure(404)),
    },
  ];

  it.each(
    UNAVAILABLE_STATES,
  )('on $state, says to ask for a new invitation and offers Voltar, not Entrar', async ({
    arrange,
  }) => {
    arrange();
    await setup();

    expect(
      await screen.findByText(
        m.ministry_invitation_unavailable_signed_in_description(),
      ),
    ).toBeVisible();
    // The page content, not the shell's user menu.
    const page = screen.getByRole('main');
    expect(
      within(page).getByRole('button', { name: m.ministry_invitation_back() }),
    ).toBeVisible();
    expect(within(page).queryByRole('link', { name: 'Entrar' })).toBeNull();
    expect(within(page).queryByRole('button', { name: 'Entrar' })).toBeNull();
    expect(within(page).queryByText(/Entre com o login/)).toBeNull();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: m.ministry_invitation_unavailable_title(),
      }),
    ).toBeVisible();
  });

  it.each(
    UNAVAILABLE_STATES,
  )('on $state reached from another page, Voltar returns to that page', async ({
    arrange,
  }) => {
    const { default: userEvent } = await import('@testing-library/user-event');
    arrange();

    const { router } = renderRoute({ initialPath: '/app/notifications' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/notifications');
    });
    await router.navigate({
      to: '/app/invitations/church/$invitationId/review',
      params: { invitationId: 'invitation-1' },
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: m.ministry_invitation_back() }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/notifications');
    });
  });

  it.each(
    UNAVAILABLE_STATES,
  )('on $state opened directly, Voltar goes to Início', async ({ arrange }) => {
    arrange();
    const { user, router } = await setup();

    await user.click(
      await screen.findByRole('button', { name: m.ministry_invitation_back() }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
  });

  it('accepts with the review token, then lands home in the invited Church', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    acceptChurchInvitation.mockResolvedValue({
      kind: 'full-success',
      churchId: 'church-b',
    });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });
    selectActiveChurch.mockResolvedValue({ churchId: 'church-b' });
    const { user, router } = await setup();

    await clickAccept(user);

    expect(acceptChurchInvitation).toHaveBeenCalledWith('invitation-1', {
      idempotencyKey: expect.any(String),
      reviewToken: 'token-1',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-b' });
  });

  it('cannot double submit: Accept is busy and disabled while the request runs', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    acceptChurchInvitation.mockReturnValue(new Promise(() => {}));
    const { user } = await setup();

    await clickAccept(user);

    const busy = await screen.findByRole('button', {
      name: m.ministry_invitation_accepting(),
    });
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(acceptChurchInvitation).toHaveBeenCalledTimes(1);
  });

  it('on offer-changed, refetches and announces the notice before a new Accept', async () => {
    getChurchInvitationReviewStatus
      .mockResolvedValueOnce(REDEEMABLE)
      .mockResolvedValue({
        ...REDEEMABLE,
        churchAccessLevel: 'admin',
        reviewToken: 'token-2',
      });
    acceptChurchInvitation.mockResolvedValueOnce({ kind: 'offer-changed' });
    const { user } = await setup();

    await clickAccept(user);

    expect(
      await screen.findByText(m.ministry_invitation_offer_changed_title()),
    ).toBeVisible();
    expect(await screen.findByText(m.join_church_access_admin())).toBeVisible();
    expect(getChurchInvitationReviewStatus).toHaveBeenCalledTimes(2);

    acceptChurchInvitation.mockReturnValue(new Promise(() => {}));
    await clickAccept(user);
    expect(acceptChurchInvitation).toHaveBeenLastCalledWith('invitation-1', {
      idempotencyKey: expect.any(String),
      reviewToken: 'token-2',
    });
  });

  it('on an accept-time already-accepted, continues into that Church', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    acceptChurchInvitation.mockResolvedValue({
      kind: 'already-accepted',
      churchId: 'church-b',
    });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });
    selectActiveChurch.mockResolvedValue({ churchId: 'church-b' });
    const { user, router } = await setup();

    await clickAccept(user);

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-b' });
  });

  it('on an accept-time identity mismatch, shows the wrong login with the masked email', async () => {
    getChurchInvitationReviewStatus
      .mockResolvedValueOnce(REDEEMABLE)
      .mockResolvedValue({
        kind: 'identity-mismatch',
        maskedEmail: 'b***@example.test',
      });
    acceptChurchInvitation.mockRejectedValue(refusal(403, 'FORBIDDEN'));
    const { user } = await setup();

    await clickAccept(user);

    expect(
      await screen.findByText(
        m.ministry_invitation_wrong_login_description({
          maskedEmail: 'b***@example.test',
        }),
      ),
    ).toBeVisible();
  });

  it('on a retryable failure, shows an inline error and keeps Accept enabled', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    acceptChurchInvitation.mockResolvedValue({
      kind: 'retryable-failure',
      reason: 'IDENTITY_FAILED',
    });
    const { user } = await setup();

    await clickAccept(user);

    expect(
      await screen.findByText(
        m.church_invitation_review_accept_retry_description(),
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeEnabled();
  });

  it('when the accept request fails, says so and keeps Accept usable (#1578)', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    acceptChurchInvitation.mockRejectedValue(
      new AxiosError('Network Error', 'ERR_NETWORK'),
    );
    const { user } = await setup();

    await clickAccept(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.common_generic_error(),
    );
    expect(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeEnabled();
  });

  it('on a terminal failure, says to ask for a new invitation, with no sign-in, and disables Accept', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    acceptChurchInvitation.mockRejectedValue(
      refusal(404, 'INVITATION_UNAVAILABLE'),
    );
    const { user } = await setup();

    await clickAccept(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      m.ministry_invitation_unavailable_signed_in_description(),
    );
    expect(within(alert).queryByText(/Entre com o login/)).toBeNull();
    expect(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeDisabled();
  });

  it('asks for confirmation, calls the public decline, and shows the declined state', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    declineChurchInvitation.mockResolvedValue({ kind: 'declined' });
    const { user } = await setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_decline(),
      }),
    );
    expect(declineChurchInvitation).not.toHaveBeenCalled();
    expect(
      screen.getByText(m.church_invitation_review_decline_notice()),
    ).toBeVisible();

    await user.click(
      screen.getByRole('button', {
        name: m.ministry_invitation_decline_confirm(),
      }),
    );

    expect(declineChurchInvitation).toHaveBeenCalledWith('invitation-1');
    expect(await screen.findByText(m.join_declined_title())).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeNull();
    // #1575: a signed-in person gets a way home, not "Pode fechar esta página".
    expect(
      screen.getByText(
        m.invitation_declined_description({ churchName: 'St. Peter' }),
      ),
    ).toBeVisible();
    expect(screen.queryByText(m.join_declined_description())).toBeNull();
    expect(
      screen.getByRole('button', {
        name: m.ministry_invitation_continue_home(),
      }),
    ).toBeVisible();
  });

  it.each([
    [500, m.common_generic_error()],
    [429, m.ministry_invitation_throttled_title()],
  ])('when the decline fails with %s, says so instead of "not available" (#1581)', async (status, message) => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    declineChurchInvitation.mockRejectedValue(
      new AxiosError('failed', String(status), undefined, undefined, {
        status,
        data: {},
      } as never),
    );
    const { user } = await setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_decline(),
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: m.ministry_invitation_decline_confirm(),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(
      screen.queryByText(m.ministry_invitation_unavailable_title()),
    ).toBeNull();
    expect(
      screen.getByRole('button', {
        name: m.ministry_invitation_decline_confirm(),
      }),
    ).toBeEnabled();
  });

  it('cancels the decline confirmation without calling the API', async () => {
    getChurchInvitationReviewStatus.mockResolvedValue(REDEEMABLE);
    const { user } = await setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_decline(),
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: m.ministry_invitation_decline_cancel(),
      }),
    );

    expect(declineChurchInvitation).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeEnabled();
  });
});
