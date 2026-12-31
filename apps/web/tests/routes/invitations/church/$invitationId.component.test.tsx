import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getSession = vi.fn();
const notify = vi.fn();
const useSession = vi.fn();
const getVolunteerDashboard = vi.fn();
const previewChurchInvitation = vi.fn();
const requestChurchInvitationVerificationCode = vi.fn();
const redeemChurchInvitation = vi.fn();
const declineChurchInvitation = vi.fn();

// Home's notice travels outside the URL; the test reads what was left for it.
vi.mock('@/shared/utils/home-notice', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/shared/utils/home-notice')>();
  return { ...actual, leaveHomeNotice: vi.fn(actual.leaveHomeNotice) };
});

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
    useSession: () => useSession(),
    // biome-ignore lint/style/useNamingConvention: the auth client's own property name
    $store: { notify: (...args: unknown[]) => notify(...args) },
    organization: {
      getActiveMember: vi.fn(),
    },
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  volunteerApi: {
    getVolunteerDashboard: (...args: unknown[]) =>
      getVolunteerDashboard(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  redemptionApi: {
    previewChurchInvitation: (...args: unknown[]) =>
      previewChurchInvitation(...args),
    requestChurchInvitationVerificationCode: (...args: unknown[]) =>
      requestChurchInvitationVerificationCode(...args),
    redeemChurchInvitation: (...args: unknown[]) =>
      redeemChurchInvitation(...args),
    declineChurchInvitation: (...args: unknown[]) =>
      declineChurchInvitation(...args),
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

const PLAIN_PREVIEW = {
  email: 'first-admin@example.test',
  churchName: 'St. Peter',
  churchAccessLevel: 'admin' as const,
  expiresAt: '2099-01-01T00:00:00.000Z',
  inviterName: null as string | null,
  ministries: [],
};

const PAIRED_PREVIEW = {
  email: 'invitee@example.test',
  churchName: 'St. Peter',
  churchAccessLevel: 'member' as const,
  expiresAt: '2099-01-01T00:00:00.000Z',
  ministry: {
    invitationId: 'ministry-invitation-1',
    name: 'Worship',
    ministryAccessLevel: 'leader' as const,
    roleNames: ['Singer', 'Guitar'],
  },
  ministries: [
    {
      invitationId: 'ministry-invitation-1',
      name: 'Worship',
      ministryAccessLevel: 'leader' as const,
      roleNames: ['Singer', 'Guitar'],
    },
  ],
};

const INITIAL_PATH = '/invitations/church/church-invitation-1';

function axiosErrorWithStatus(status: number): AxiosError {
  return new AxiosError('Request failed', undefined, undefined, undefined, {
    status,
    data: {},
  } as never);
}

const EMPTY_DASHBOARD = {
  upcomingAssignments: [],
  unreadNotificationCount: 0,
  notificationPreview: [],
  defaultMinistryId: undefined,
  ministryOptions: [],
};

async function openStepTwo() {
  const { default: userEvent } = await import('@testing-library/user-event');
  requestChurchInvitationVerificationCode.mockResolvedValue({ status: 'sent' });
  const rendered = renderRoute({
    initialPath: INITIAL_PATH,
    churchTimezone: 'UTC',
  });
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', { name: m.join_send_code() }),
  );
  await screen.findByLabelText(m.join_code_label());
  return { user, ...rendered };
}

interface FillJoinFormInput {
  user: Awaited<ReturnType<typeof openStepTwo>>['user'];
  password?: string;
}

async function fillAndJoin({
  user,
  password = 'correct-horse-battery-staple',
}: FillJoinFormInput): Promise<void> {
  await user.type(screen.getByLabelText(m.join_code_label()), '123456');
  await user.type(screen.getByLabelText(m.join_name_label()), 'New Person');
  await user.type(screen.getByLabelText(m.join_password_label()), password);
  await user.click(screen.getByRole('button', { name: m.join_submit() }));
}

describe('the public Church Invitation join route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ data: { user: { id: 'u1' } } });
    useSession.mockReturnValue({ isPending: false });
    getVolunteerDashboard.mockResolvedValue(EMPTY_DASHBOARD);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows a skeleton on first load, then keeps the content during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    previewChurchInvitation.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = renderRoute({
      initialPath: INITIAL_PATH,
      churchTimezone: 'UTC',
    });

    const busy = await screen.findByLabelText(m.join_loading());
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    previewChurchInvitation.mockReturnValue(new Promise(() => undefined));
    release(PLAIN_PREVIEW);
    expect(
      await screen.findByText(
        m.join_church_access({ accessLevel: m.join_church_access_admin() }),
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText(m.join_loading())).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(previewChurchInvitation).toHaveBeenCalledTimes(2),
    );
    expect(
      screen.getByText(
        m.join_church_access({ accessLevel: m.join_church_access_admin() }),
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText(m.join_loading())).toBeNull();
  });

  it('says who invited, by name', async () => {
    previewChurchInvitation.mockResolvedValue({
      ...PLAIN_PREVIEW,
      inviterName: 'Helena Duarte',
    });
    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(
      await screen.findByText(
        'Helena Duarte convidou você como Administrador.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Você foi convidado/)).toBeNull();
  });

  it('shows a plain first-admin invitation in step 1 with Send code and Decline but no Ministry', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('heading', {
        name: m.join_title({ churchName: 'St. Peter' }),
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        m.join_church_access({ accessLevel: m.join_church_access_admin() }),
      ),
    ).toBeVisible();
    const email = screen.getByLabelText(
      m.join_email_label(),
    ) as HTMLInputElement;
    expect(email.value).toBe('first-admin@example.test');
    expect(email).toHaveAttribute('readonly');
    expect(
      screen.getByRole('button', { name: m.join_send_code() }),
    ).toBeEnabled();
    expect(
      screen.queryByLabelText(m.join_name_label()),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Worship/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: m.join_decline() }),
    ).toBeEnabled();
    expect(previewChurchInvitation).toHaveBeenCalledWith('church-invitation-1');
  });

  it('shows the invitation in the full-screen card, with no app sidebar', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    const card = await screen.findByRole('main');
    expect(
      await within(card).findByRole('heading', {
        name: m.join_title({ churchName: 'St. Peter' }),
      }),
    ).toBeVisible();
    expect(within(card).getByText(appConfig.appName)).toBeVisible();
    expect(screen.queryByRole('link', { name: m.nav_home() })).toBeNull();
  });

  describe('declining from step 1', () => {
    async function openDecline() {
      const { default: userEvent } = await import(
        '@testing-library/user-event'
      );
      previewChurchInvitation.mockResolvedValue(PAIRED_PREVIEW);
      renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });
      const user = userEvent.setup();
      await user.click(
        await screen.findByRole('button', { name: m.join_decline() }),
      );
      return user;
    }

    it('does nothing when the confirmation is cancelled', async () => {
      const user = await openDecline();
      expect(
        await screen.findByRole('alertdialog', {
          name: m.join_decline_confirm_title(),
        }),
      ).toBeVisible();

      await user.click(
        screen.getByRole('button', { name: m.join_decline_cancel() }),
      );

      expect(declineChurchInvitation).not.toHaveBeenCalled();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: m.join_send_code() }),
      ).toBeVisible();
    });

    it('declines on confirmation and tells the recipient they may close the page', async () => {
      declineChurchInvitation.mockResolvedValue({ kind: 'declined' });
      const user = await openDecline();

      await user.click(
        await screen.findByRole('button', { name: m.join_decline_confirm() }),
      );

      expect(await screen.findByText(m.join_declined_title())).toBeVisible();
      expect(screen.getByText(m.join_declined_description())).toBeVisible();
      expect(declineChurchInvitation).toHaveBeenCalledWith(
        'church-invitation-1',
      );
      expect(
        screen.queryByRole('button', { name: m.join_send_code() }),
      ).not.toBeInTheDocument();
    });

    it('gives a signed-in person a way home instead of "Pode fechar esta página" (#1575)', async () => {
      useSession.mockReturnValue({
        isPending: false,
        data: { user: { email: 'invitee@example.test' } },
      });
      declineChurchInvitation.mockResolvedValue({ kind: 'declined' });
      const user = await openDecline();

      await user.click(
        await screen.findByRole('button', { name: m.join_decline_confirm() }),
      );

      expect(
        await screen.findByText(
          m.invitation_declined_description({ churchName: 'St. Peter' }),
        ),
      ).toBeVisible();
      expect(screen.queryByText(m.join_declined_description())).toBeNull();
      expect(
        await screen.findByRole('button', {
          name: m.ministry_invitation_continue_home(),
        }),
      ).toBeVisible();
    });

    it('shows the unavailable recovery UI when the invitation is gone', async () => {
      declineChurchInvitation.mockRejectedValue(axiosErrorWithStatus(404));
      const user = await openDecline();

      await user.click(
        await screen.findByRole('button', { name: m.join_decline_confirm() }),
      );

      expect(
        await screen.findByText(m.redemption_failure_unavailable_title()),
      ).toBeVisible();
      expect(screen.getByRole('link', { name: m.join_log_in() })).toBeVisible();
    });

    it('on a server error, says so and keeps the invitation actionable (#1581)', async () => {
      declineChurchInvitation.mockRejectedValue(axiosErrorWithStatus(500));
      const user = await openDecline();

      await user.click(
        await screen.findByRole('button', { name: m.join_decline_confirm() }),
      );

      expect(await screen.findByText(m.common_generic_error())).toBeVisible();
      expect(
        screen.queryByText(m.redemption_failure_unavailable_title()),
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: m.join_decline() }),
      ).toBeVisible();
    });

    it('says Too many requests when throttled and keeps the invitation actionable', async () => {
      declineChurchInvitation.mockRejectedValue(axiosErrorWithStatus(429));
      const user = await openDecline();

      await user.click(
        await screen.findByRole('button', { name: m.join_decline_confirm() }),
      );

      expect(await screen.findByText(m.join_too_many_requests())).toBeVisible();
      expect(
        screen.getByRole('button', { name: m.join_send_code() }),
      ).toBeVisible();
    });

    it('renders the decline copy in pt-BR from the catalog', async () => {
      await openDecline();

      expect(
        await screen.findByRole('alertdialog', { name: 'Recusar convite?' }),
      ).toBeVisible();
    });
  });

  it('shows the paired Ministry, its Ministry Access Level and Roles', async () => {
    previewChurchInvitation.mockResolvedValue(PAIRED_PREVIEW);

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(
      await screen.findByText(
        m.join_ministry_access({
          ministryName: 'Worship',
          accessLevel: m.join_ministry_access_leader(),
        }),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(m.join_ministry_roles({ roles: 'Singer, Guitar' })),
    ).toBeVisible();
  });

  it('offers a recipient who already has a login the signed-in review of the whole offer', async () => {
    previewChurchInvitation.mockResolvedValue(PAIRED_PREVIEW);

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('link', { name: m.join_sign_in_to_review() }),
    ).toHaveAttribute(
      'href',
      '/app/invitations/ministry/ministry-invitation-1',
    );
  });

  it('offers a plain Church invitation the signed-in review up front, without revealing whether the email is registered', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('link', { name: m.join_sign_in_to_accept() }),
    ).toHaveAttribute('href', `/app${INITIAL_PATH}/review`);
    expect(
      screen.getByRole('button', { name: m.join_send_code() }),
    ).toBeVisible();
  });

  it('sends a plain invitation to a signed-in User with the invited email straight to the review', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    useSession.mockReturnValue({
      isPending: false,
      data: { user: { email: 'First-Admin@example.test' } },
    });

    const { router } = renderRoute({
      initialPath: INITIAL_PATH,
      churchTimezone: 'UTC',
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/app${INITIAL_PATH}/review`);
    });
  });

  it('keeps a User signed in with another email on the public page', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    useSession.mockReturnValue({
      isPending: false,
      data: { user: { email: 'someone-else@example.test' } },
    });

    const { router } = renderRoute({
      initialPath: INITIAL_PATH,
      churchTimezone: 'UTC',
    });

    expect(
      await screen.findByRole('button', { name: m.join_send_code() }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe(INITIAL_PATH);
  });

  it('shows every pending Ministry half of the offer', async () => {
    previewChurchInvitation.mockResolvedValue({
      ...PAIRED_PREVIEW,
      ministries: [
        ...PAIRED_PREVIEW.ministries,
        {
          invitationId: 'ministry-invitation-2',
          name: 'Kids',
          ministryAccessLevel: 'volunteer' as const,
          roleNames: [],
        },
      ],
    });

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(
      await screen.findByText(
        m.join_ministry_access({
          ministryName: 'Worship',
          accessLevel: m.join_ministry_access_leader(),
        }),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        m.join_ministry_access({
          ministryName: 'Kids',
          accessLevel: m.join_ministry_access_volunteer(),
        }),
      ),
    ).toBeVisible();
  });

  it('explains an unavailable invitation and offers Log in', async () => {
    previewChurchInvitation.mockRejectedValue(axiosErrorWithStatus(404));

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(
      await screen.findByText(m.redemption_failure_unavailable_title()),
    ).toBeVisible();
    expect(
      screen.getByText(m.redemption_failure_unavailable_description()),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: m.join_log_in() })).toHaveAttribute(
      'href',
      '/login',
    );
    // The sentence titles the page, and Entrar is button-sized (#2063).
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: m.redemption_failure_unavailable_title(),
      }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: m.join_log_in() })).toHaveClass(
      'min-h-11',
    );
  });

  it('keeps throttling distinct from an unavailable invitation', async () => {
    previewChurchInvitation.mockRejectedValue(axiosErrorWithStatus(429));

    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });

    expect(await screen.findByText(m.join_too_many_requests())).toBeVisible();
    expect(
      screen.queryByText(m.redemption_failure_unavailable_title()),
    ).not.toBeInTheDocument();
  });

  it('on a server error reading a valid invitation, offers a retry instead of the dead-link notice (#1581)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    previewChurchInvitation
      .mockRejectedValueOnce(axiosErrorWithStatus(500))
      .mockRejectedValueOnce(axiosErrorWithStatus(500))
      .mockResolvedValue(PLAIN_PREVIEW);
    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });
    const user = userEvent.setup();

    expect(
      await screen.findByText(m.common_generic_error(), undefined, {
        timeout: 4000,
      }),
    ).toBeVisible();
    expect(
      screen.queryByText(m.redemption_failure_unavailable_title()),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: m.common_retry() }));

    expect(
      await screen.findByRole('button', { name: m.join_send_code() }),
    ).toBeVisible();
  });

  it('on a server error sending the code, says so, not "too many requests" (#1581)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    requestChurchInvitationVerificationCode.mockRejectedValue(
      axiosErrorWithStatus(500),
    );
    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: m.join_send_code() }),
    );

    expect(await screen.findByText(m.common_generic_error())).toBeVisible();
    expect(screen.queryByText(m.join_too_many_requests())).toBeNull();
    expect(
      screen.getByRole('button', { name: m.join_send_code() }),
    ).toBeEnabled();
  });

  it('moves to step 2 after Send code, keeps the email fixed and starts the resend cooldown', async () => {
    previewChurchInvitation.mockResolvedValue(PAIRED_PREVIEW);

    await openStepTwo();

    expect(requestChurchInvitationVerificationCode).toHaveBeenCalledWith(
      'church-invitation-1',
    );
    expect(
      screen.getByText(m.join_code_sent({ email: 'invitee@example.test' })),
    ).toBeVisible();
    expect(screen.getByLabelText(m.join_name_label())).toBeEnabled();
    expect(screen.getByLabelText(m.join_password_label())).toBeEnabled();
    expect(
      screen.getByRole('button', { name: /Reenviar em \d+s/ }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('textbox', { name: m.join_email_label() }),
    ).toBeNull();
  });

  it('stays on step 1 and says Too many requests when the code request is throttled', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    requestChurchInvitationVerificationCode.mockRejectedValue(
      axiosErrorWithStatus(429),
    );
    renderRoute({ initialPath: INITIAL_PATH, churchTimezone: 'UTC' });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: m.join_send_code() }),
    );

    expect(await screen.findByText(m.join_too_many_requests())).toBeVisible();
    expect(
      screen.queryByLabelText(m.join_code_label()),
    ).not.toBeInTheDocument();
  });

  it('marks each invalid field, describes it by its error and focuses the first (#1582)', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    const { user } = await openStepTwo();

    await user.click(screen.getByRole('button', { name: m.join_submit() }));

    const code = screen.getByLabelText(m.join_code_label());
    await waitFor(() => expect(code).toHaveFocus());
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(code).toHaveAccessibleDescription(m.join_validation_code());
    expect(
      screen.getByLabelText(m.join_name_label()),
    ).toHaveAccessibleDescription(m.join_validation_name());
    expect(screen.getByLabelText(m.join_password_label())).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(redeemChurchInvitation).not.toHaveBeenCalled();
  });

  it('announces a refused code resend under the code field (#1582)', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    const { user } = await openStepTwo();
    requestChurchInvitationVerificationCode.mockRejectedValue(
      axiosErrorWithStatus(429),
    );
    // Only Date is faked, so the cooldown ticks over on the next real second.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 10 * 60 * 1000);

    await user.click(
      await screen.findByRole(
        'button',
        { name: m.join_resend_code() },
        { timeout: 3000 },
      ),
    );

    const code = screen.getByLabelText(m.join_code_label());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.join_too_many_requests(),
    );
    expect(code).toHaveAccessibleDescription(m.join_too_many_requests());
  });

  it('refuses a password shorter than eight characters without submitting', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    const { user } = await openStepTwo();

    await fillAndJoin({ user, password: 'short' });

    expect(await screen.findByText(m.join_validation_password())).toBeVisible();
    expect(redeemChurchInvitation).not.toHaveBeenCalled();
  });

  it('joins a plain invitation and continues to Home', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'full-success',
      volunteerId: null,
    });
    const { user, router } = await openStepTwo();

    await fillAndJoin({ user });

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(redeemChurchInvitation).toHaveBeenCalledWith(
      'church-invitation-1',
      expect.objectContaining({ code: '123456', name: 'New Person' }),
    );
    expect(getSession).toHaveBeenCalled();
    // Home greets from the session store, which the redemption went around.
    expect(notify).toHaveBeenCalledWith('$sessionSignal');
  });

  it('continues to Home, not the review redirect, once the invitee is signed in after a redeem', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'full-success',
      volunteerId: null,
    });
    getSession.mockImplementation(async () => {
      useSession.mockReturnValue({
        isPending: false,
        data: { user: { email: 'First-Admin@example.test' } },
      });
      return { data: { user: { id: 'u1' } } };
    });
    const { user, router } = await openStepTwo();

    await fillAndJoin({ user });

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(router.history.location.pathname).not.toContain('/review');
  });

  it('continues a Church-only join to Home carrying the Church and Ministry names', async () => {
    previewChurchInvitation.mockResolvedValue(PAIRED_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'church-only',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchId: 'church-1',
      destinationChurchName: 'St. Peter',
      ministryInvitationId: 'ministry-invitation-1',
      ministryName: 'Worship',
    });
    const { user, router } = await openStepTwo();

    await fillAndJoin({ user });

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(leaveHomeNotice).toHaveBeenCalledWith({
      joinedChurch: 'St. Peter',
      invitedMinistry: 'Worship',
    });
  });

  it.each([
    500, 429,
  ])('when the join request fails with %s, says so and keeps Participar usable (#1578)', async (status) => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    redeemChurchInvitation.mockRejectedValue(axiosErrorWithStatus(status));
    const { user } = await openStepTwo();

    await fillAndJoin({ user });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      status === 429 ? m.join_too_many_requests() : m.common_generic_error(),
    );
    expect(screen.getByRole('button', { name: m.join_submit() })).toBeEnabled();
  });

  it('after a failed code, clears it and offers a new code', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'terminal-failure',
      reason: 'VERIFICATION_FAILED',
    });
    const { user } = await openStepTwo();

    await fillAndJoin({ user });

    expect(
      await screen.findByText(m.redemption_failure_code_title()),
    ).toBeVisible();
    const code = screen.getByLabelText(m.join_code_label()) as HTMLInputElement;
    await waitFor(() => expect(code.value).toBe(''));
    expect(screen.getByRole('button', { name: m.join_submit() })).toBeEnabled();
  });

  it('offers Try again after a retryable failure without clearing the code', async () => {
    previewChurchInvitation.mockResolvedValue(PAIRED_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'retryable-failure',
      reason: 'IDENTITY_FAILED',
    });
    const { user } = await openStepTwo();

    await fillAndJoin({ user });

    expect(
      await screen.findByText(m.redemption_failure_retryable_description()),
    ).toBeVisible();
    expect(
      (screen.getByLabelText(m.join_code_label()) as HTMLInputElement).value,
    ).toBe('123456');
    expect(
      screen.getByRole('button', { name: 'Tente novamente' }),
    ).toBeEnabled();
  });

  it('sends a plain recipient whose email already has a login to the signed-in review', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'terminal-failure',
      reason: 'EMAIL_ALREADY_REGISTERED',
    });
    const { user } = await openStepTwo();

    await fillAndJoin({ user });

    const notice = await screen.findByRole('alert');
    expect(
      within(notice).getByText(m.redemption_failure_registered_description()),
    ).toBeVisible();
    // The description doesn't repeat its title (#1582).
    expect(
      notice.textContent?.split(m.redemption_failure_registered_title()),
    ).toHaveLength(2);
    expect(
      within(notice).getByRole('link', { name: m.join_sign_in_to_accept() }),
    ).toHaveAttribute('href', `/app${INITIAL_PATH}/review`);
    expect(
      screen.getByRole('button', { name: m.join_submit() }),
    ).toBeDisabled();
  });

  it('sends a paired recipient whose email already has a login to the signed-in review', async () => {
    previewChurchInvitation.mockResolvedValue(PAIRED_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'terminal-failure',
      reason: 'EMAIL_ALREADY_REGISTERED',
    });
    const { user } = await openStepTwo();

    await fillAndJoin({ user });

    const notice = await screen.findByRole('alert');
    expect(
      within(notice).getByText(m.redemption_failure_registered_description()),
    ).toBeVisible();
    expect(
      within(notice).getByRole('link', { name: m.join_sign_in_to_review() }),
    ).toHaveAttribute(
      'href',
      '/app/invitations/ministry/ministry-invitation-1',
    );
  });

  it('disables Join when the invitation became unavailable mid-join', async () => {
    previewChurchInvitation.mockResolvedValue(PLAIN_PREVIEW);
    redeemChurchInvitation.mockResolvedValue({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    const { user } = await openStepTwo();

    await fillAndJoin({ user });

    expect(
      await screen.findByText(m.redemption_failure_unavailable_title()),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: m.join_submit() }),
    ).toBeDisabled();
  });
});
