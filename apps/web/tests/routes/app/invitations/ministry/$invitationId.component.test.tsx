import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import { resolvedActiveChurchStatus } from '@/tests/setup/active-church';
import {
  callerCapabilitiesApiMock,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import { renderRoute } from '@/tests/setup/render-route';

interface SignOutOptions {
  fetchOptions: { onSuccess: () => void };
}

interface RefusalFixture {
  status: number;
  code: string;
}

function refused({ status, code }: RefusalFixture): AxiosError {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data: { error: code, message: 'server sentence' },
  } as AxiosResponse);
}

const getSession = vi.fn();
const signOut = vi.fn();
const getMinistryInvitationStatus = vi.fn();
const acceptMinistryInvitation = vi.fn();
const declineMinistryInvitation = vi.fn();
const getVolunteerTransferPreview = vi.fn();
const confirmVolunteerTransfer = vi.fn();
const listActiveChurchOptions = vi.fn();
const selectActiveChurch = vi.fn();
const getActiveChurchStatus = vi.fn();
const getNotifications = vi.fn();

// Home's notice travels outside the URL; the test reads what was left for it.
vi.mock('@/shared/utils/home-notice', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/shared/utils/home-notice')>();
  return { ...actual, leaveHomeNotice: vi.fn(actual.leaveHomeNotice) };
});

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
    getMinistryInvitationStatus: (...args: unknown[]) =>
      getMinistryInvitationStatus(...args),
    acceptMinistryInvitation: (...args: unknown[]) =>
      acceptMinistryInvitation(...args),
    declineMinistryInvitation: (...args: unknown[]) =>
      declineMinistryInvitation(...args),
    getVolunteerTransferPreview: (...args: unknown[]) =>
      getVolunteerTransferPreview(...args),
    confirmVolunteerTransfer: (...args: unknown[]) =>
      confirmVolunteerTransfer(...args),
  },
  activeChurchApi: {
    getActiveChurchStatus: (...args: unknown[]) =>
      getActiveChurchStatus(...args),
    listActiveChurchOptions: (...args: unknown[]) =>
      listActiveChurchOptions(...args),
    selectActiveChurch: (...args: unknown[]) => selectActiveChurch(...args),
  },
}));

const ACCEPTED = {
  kind: 'already-accepted' as const,
  churchId: 'church-1',
  acceptedAt: '2026-12-04T15:00:00.000Z',
  churchTimeZone: 'America/Sao_Paulo',
  inviterName: 'Paula Lima',
  ministryName: 'Recepção',
  ministryAccessLevel: 'volunteer' as const,
  roleNames: ['Porta', 'Boas-vindas'],
};

const REDEEMABLE = {
  kind: 'redeemable' as const,
  invitationKind: 'ministry-only' as const,
  email: 'existing-member@example.test',
  churchName: 'St. Peter',
  ministryName: 'Care',
  ministryAccessLevel: 'volunteer' as const,
  roleNames: ['Host'],
  expiresAt: '2099-01-01T00:00:00.000Z',
  churchAccessLevel: null,
  ministries: [
    {
      invitationId: 'invitation-1',
      ministryName: 'Care',
      ministryAccessLevel: 'volunteer' as const,
      roleNames: ['Host'],
      inviterName: 'Ana Admin',
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
  ],
  reviewToken: 'token-1',
};

/** A Church offer: ChurchAdmin, Worship as Volunteer with a Role, Kids as leader with no Roles. */
const BUNDLE = {
  ...REDEEMABLE,
  invitationKind: 'chained' as const,
  ministryName: 'Worship',
  roleNames: ['Usher'],
  churchAccessLevel: 'admin' as const,
  ministries: [
    {
      invitationId: 'invitation-1',
      ministryName: 'Worship',
      ministryAccessLevel: 'volunteer' as const,
      roleNames: ['Usher'],
      inviterName: 'Ana Admin',
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
    {
      invitationId: 'invitation-2',
      ministryName: 'Kids',
      ministryAccessLevel: 'leader' as const,
      roleNames: [],
      inviterName: 'Bia Leader',
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
  ],
  reviewToken: 'token-bundle',
};

const CHURCH_OPTION = {
  churchId: 'church-1',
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

describe('the existing-member Ministry Invitation redemption route', () => {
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

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a skeleton on first load, then keeps the content during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    getMinistryInvitationStatus.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });

    const busy = await screen.findByLabelText(m.ministry_invitation_loading());
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    getMinistryInvitationStatus.mockReturnValue(new Promise(() => undefined));
    release(REDEEMABLE);
    expect(
      await screen.findByText(
        m.ministry_invitation_title({ ministryName: 'Care' }),
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText(m.ministry_invitation_loading())).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(getMinistryInvitationStatus).toHaveBeenCalledTimes(2),
    );
    expect(
      screen.getByText(m.ministry_invitation_title({ ministryName: 'Care' })),
    ).toBeVisible();
    expect(screen.queryByLabelText(m.ministry_invitation_loading())).toBeNull();
  });

  it('renders on a plain-HTTP origin without crypto.randomUUID', async () => {
    // Plain HTTP off localhost (a LAN IP or `*.dev.home.arpa`) is not a
    // secure context: the browser has `getRandomValues` but no `randomUUID`.
    vi.stubGlobal('crypto', {
      getRandomValues: crypto.getRandomValues.bind(crypto),
    });
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(
        m.ministry_invitation_title({ ministryName: 'Care' }),
      ),
    ).toBeVisible();
  });

  it('renders within the app shell with Ministry, Ministry Access Level and Roles', async () => {
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(
        m.ministry_invitation_title({ ministryName: 'Care' }),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(m.ministry_invitation_ministry_label()),
    ).toBeVisible();
    expect(screen.getByText('Care', { selector: 'dd' })).toBeVisible();
    expect(
      screen.getByText(m.ministry_invitation_accepted_joins_as()),
    ).toBeVisible();
    expect(
      screen.getByText(m.ministry_invitation_access_volunteer()),
    ).toBeVisible();
    expect(screen.getByText('Host')).toBeVisible();
    expect(screen.queryByLabelText('Email')).toBeNull();
    // Home › Ministry invitation, not the raw path segments.
    const breadcrumb = screen.getByRole('navigation', {
      name: m.shell_breadcrumb(),
    });
    expect(within(breadcrumb).getByText(m.nav_home())).toBeVisible();
    expect(
      within(breadcrumb).getByText(m.breadcrumb_ministry_invitation()),
    ).toBeVisible();
    expect(within(breadcrumb).queryByText(m.nav_invitations())).toBeNull();
  });

  it('with a resolved Active Church, shows that Church, the sections the caller can reach and the bell', async () => {
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    listActiveChurchOptions.mockResolvedValue({
      churches: [{ ...CHURCH_OPTION, name: 'Grace Chapel' }],
    });
    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ isChurchAdmin: true }),
    );

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(
        m.ministry_invitation_title({ ministryName: 'Care' }),
      ),
    ).toBeVisible();
    await expectChurchShell({ churchName: 'Grace Chapel' });
  });

  it('with no Active Church, shows the invitation as the full-screen card with no sidebar', async () => {
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    getActiveChurchStatus.mockResolvedValue({ status: 'no_membership' });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(
        m.ministry_invitation_title({ ministryName: 'Care' }),
      ),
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

  it('on an unavailable invitation with a resolved Active Church, keeps that Church shell and offers no Entrar', async () => {
    getMinistryInvitationStatus.mockResolvedValue({ kind: 'unavailable' });
    listActiveChurchOptions.mockResolvedValue({
      churches: [{ ...CHURCH_OPTION, name: 'Grace Chapel' }],
    });
    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ isChurchAdmin: true }),
    );

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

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

  it('while the Active Church status is still loading, shows a busy page, not a blank one', async () => {
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    getActiveChurchStatus.mockReturnValue(new Promise(() => undefined));

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    const busy = await screen.findByRole('status', {
      name: m.shell_route_loading(),
    });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(
      screen.queryByText(m.ministry_invitation_title({ ministryName: 'Care' })),
    ).toBeNull();
  });

  it('shows Leader access and no Roles for a leader invitation without Roles', async () => {
    getMinistryInvitationStatus.mockResolvedValue({
      ...REDEEMABLE,
      ministryAccessLevel: 'leader',
      roleNames: [],
      ministries: [
        {
          ...REDEEMABLE.ministries[0],
          ministryAccessLevel: 'leader',
          roleNames: [],
        },
      ],
    });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(m.ministry_invitation_access_leader()),
    ).toBeVisible();
    expect(screen.getByText(m.ministry_invitation_roles_none())).toBeVisible();
  });

  it('discloses the whole Church offer before acceptance: the new Church Access Level and every Ministry grant', async () => {
    getMinistryInvitationStatus.mockResolvedValue(BUNDLE);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: m.ministry_invitation_bundle_title({ churchName: 'St. Peter' }),
      }),
    ).toBeVisible();
    expect(screen.getByText(m.join_church_access_admin())).toBeVisible();
    expect(
      screen.getByText(m.ministry_invitation_bundle_explainer()),
    ).toBeVisible();
    const worship = screen.getByRole('region', { name: 'Worship' });
    expect(
      within(worship).getByText(m.ministry_invitation_access_volunteer()),
    ).toBeVisible();
    expect(within(worship).getByText('Usher')).toBeVisible();
    expect(within(worship).getByText('Ana Admin')).toBeVisible();
    const kids = screen.getByRole('region', { name: 'Kids' });
    expect(
      within(kids).getByText(m.ministry_invitation_access_leader()),
    ).toBeVisible();
    expect(
      within(kids).getByText(m.ministry_invitation_roles_none()),
    ).toBeVisible();
    expect(within(kids).getByText('Bia Leader')).toBeVisible();
    expect(
      within(kids).getByText(m.ministry_invitation_expires_label()),
    ).toBeVisible();
  });

  it('shows the Church as existing access, not a grant, for a standalone Ministry offer', async () => {
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(m.ministry_invitation_church_access_existing()),
    ).toBeVisible();
    expect(
      screen.queryByText(m.ministry_invitation_bundle_explainer()),
    ).toBeNull();
  });

  it('names a sender who deleted their account as Conta excluída, muted, and still accepts', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const [ministry] = REDEEMABLE.ministries;
    getMinistryInvitationStatus.mockResolvedValue({
      ...REDEEMABLE,
      ministries: [{ ...ministry, inviterName: null }],
    });
    acceptMinistryInvitation.mockReturnValue(new Promise(() => {}));

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    const name = await screen.findByText(m.person_deleted_account());
    expect(name).toHaveClass('text-muted-foreground');
    expect(name.closest('a')).toBeNull();
    expect(name.closest('dd')).not.toBeNull();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    );
    expect(acceptMinistryInvitation).toHaveBeenCalledWith('invitation-1', {
      idempotencyKey: expect.any(String),
      reviewToken: 'token-1',
    });
  });

  it('accepts with the review token of the offer on screen', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(BUNDLE);
    acceptMinistryInvitation.mockReturnValue(new Promise(() => {}));

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    expect(acceptMinistryInvitation).toHaveBeenCalledWith('invitation-1', {
      idempotencyKey: expect.any(String),
      reviewToken: 'token-bundle',
    });
  });

  it('after the offer changed, shows the refreshed offer and needs a fresh acceptance', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const shrunk = {
      ...BUNDLE,
      ministries: BUNDLE.ministries.slice(0, 1),
      reviewToken: 'token-shrunk',
    };
    getMinistryInvitationStatus
      .mockResolvedValueOnce(BUNDLE)
      .mockResolvedValue(shrunk);
    acceptMinistryInvitation.mockResolvedValueOnce({ kind: 'offer-changed' });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    expect(
      await screen.findByText(m.ministry_invitation_offer_changed_title()),
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Kids' })).toBeNull();
    });
    expect(acceptMinistryInvitation).toHaveBeenCalledTimes(1);

    acceptMinistryInvitation.mockReturnValue(new Promise(() => {}));
    await user.click(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    );
    expect(acceptMinistryInvitation).toHaveBeenLastCalledWith('invitation-1', {
      idempotencyKey: expect.any(String),
      reviewToken: 'token-shrunk',
    });
  });

  it('after the offer changed into an unusable one, shows the unavailable state', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus
      .mockResolvedValueOnce(BUNDLE)
      .mockResolvedValue({ kind: 'unavailable' });
    acceptMinistryInvitation.mockResolvedValueOnce({ kind: 'offer-changed' });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    expect(
      await screen.findByText(m.ministry_invitation_unavailable_title()),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeNull();
  });

  it("on accept, lands on Home of the invitation's Church, made active even when another one was (#1574)", async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getActiveChurchStatus.mockResolvedValue(
      resolvedActiveChurchStatus({ churchId: 'church-2' }),
    );
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockResolvedValue({
      kind: 'full-success',
      volunteerId: 'volunteer-1',
      churchId: 'church-1',
    });
    listActiveChurchOptions.mockResolvedValue({
      churches: [
        CHURCH_OPTION,
        { ...CHURCH_OPTION, churchId: 'church-2', name: 'Other' },
      ],
    });
    selectActiveChurch.mockResolvedValue({ churchId: 'church-1' });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(leaveHomeNotice).toHaveBeenCalledWith({ joinedMinistry: 'Care' });
    expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-1' });
  });

  it('on the cross-Church split, renders the Volunteer Transfer flow naming both Churches', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockResolvedValue({
      kind: 'church-only',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchId: 'church-1',
      destinationChurchName: 'St. Peter',
      ministryInvitationId: 'invitation-1',
    });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    expect(
      await screen.findByRole('heading', {
        name: m.volunteer_transfer_split_title({ churchName: 'St. Peter' }),
      }),
    ).toBeVisible();
    expect(screen.getAllByText(/Riverside Fellowship/).length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByRole('button', { name: m.volunteer_transfer_move_action() }),
    ).toBeVisible();
  });

  // #214 — the Volunteer Transfer flow's own confirmation-layer gating
  // (review acknowledgement, name-match, password length) is isolated
  // component interaction (spec's Testing Decisions), so it belongs here
  // rather than being the sole proof carried by the E2E journey
  // (tests/identity/volunteer-transfer-journey.spec.ts), which stays scoped
  // to the real cross-boundary walk.
  it('gates the review and confirm layers until acknowledged, name-matched, and password-length valid', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockResolvedValue({
      kind: 'church-only',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchId: 'church-1',
      destinationChurchName: 'St. Peter',
      ministryInvitationId: 'invitation-1',
    });
    getVolunteerTransferPreview.mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchName: 'St. Peter',
      endedMemberships: [{ ministryName: 'Youth' }],
      withdrawnAssignments: [],
    });
    confirmVolunteerTransfer.mockResolvedValue({
      kind: 'transferred',
      destinationVolunteerId: 'volunteer-2',
    });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: m.volunteer_transfer_move_action(),
      }),
    );

    const continueButton = await screen.findByRole('button', {
      name: m.volunteer_transfer_continue(),
    });
    expect(continueButton).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    expect(continueButton).toBeEnabled();
    await user.click(continueButton);

    const confirmButton = await screen.findByRole('button', {
      name: m.volunteer_transfer_confirm_title(),
    });
    expect(confirmButton).toBeDisabled();

    await user.type(
      screen.getByLabelText(m.volunteer_transfer_password_label()),
      'short',
    );
    await user.type(
      screen.getByLabelText(
        m.volunteer_transfer_type_name({ churchName: 'St. Peter' }),
      ),
      'Not St. Peter',
    );
    expect(confirmButton).toBeDisabled();

    await user.clear(
      screen.getByLabelText(m.volunteer_transfer_password_label()),
    );
    await user.type(
      screen.getByLabelText(m.volunteer_transfer_password_label()),
      'a-strong-password',
    );
    await user.clear(
      screen.getByLabelText(
        m.volunteer_transfer_type_name({ churchName: 'St. Peter' }),
      ),
    );
    await user.type(
      screen.getByLabelText(
        m.volunteer_transfer_type_name({ churchName: 'St. Peter' }),
      ),
      'St. Peter',
    );
    expect(confirmButton).toBeEnabled();

    await user.click(confirmButton);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
  });

  // #342 — the User now belongs to both Churches, so without an explicit
  // selection the dashboard guard would send them to /select-church.
  async function acceptIntoSplit() {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockResolvedValue({
      kind: 'church-only',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchId: 'church-1',
      destinationChurchName: 'St. Peter',
      ministryInvitationId: 'invitation-1',
    });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });
    selectActiveChurch.mockResolvedValue({ churchId: 'church-1' });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );
    return { router, user };
  }

  it('after the transfer commits, continues to Home with the destination Church active and the joined Ministry announced', async () => {
    getVolunteerTransferPreview.mockResolvedValue({
      kind: 'reviewable',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchName: 'St. Peter',
      endedMemberships: [{ ministryName: 'Youth' }],
      withdrawnAssignments: [],
    });
    confirmVolunteerTransfer.mockResolvedValue({
      kind: 'transferred',
      destinationVolunteerId: 'volunteer-2',
    });
    const { router, user } = await acceptIntoSplit();

    await user.click(
      await screen.findByRole('button', {
        name: m.volunteer_transfer_move_action(),
      }),
    );
    await user.click(await screen.findByRole('checkbox'));
    await user.click(
      screen.getByRole('button', { name: m.volunteer_transfer_continue() }),
    );
    await user.type(
      await screen.findByLabelText(m.volunteer_transfer_password_label()),
      'a-strong-password',
    );
    await user.type(
      screen.getByLabelText(
        m.volunteer_transfer_type_name({ churchName: 'St. Peter' }),
      ),
      'St. Peter',
    );
    await user.click(
      screen.getByRole('button', {
        name: m.volunteer_transfer_confirm_title(),
      }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-1' });
    expect(leaveHomeNotice).toHaveBeenCalledWith({ joinedMinistry: 'Care' });
  });

  it('continuing as a member continues to Home with the destination Church active', async () => {
    const { router, user } = await acceptIntoSplit();

    await user.click(
      await screen.findByRole('button', {
        name: m.volunteer_transfer_continue_as_member({
          churchName: 'St. Peter',
        }),
      }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(selectActiveChurch).toHaveBeenCalledWith({ churchId: 'church-1' });
    expect(leaveHomeNotice).not.toHaveBeenCalled();
  });

  it('falls back to Home, selecting nothing, when an explicit Church is not among the caller options', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockResolvedValue({
      kind: 'already-accepted',
      churchId: 'church-9',
    });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(selectActiveChurch).not.toHaveBeenCalled();
  });

  it('on a double-submit race where the invitation was already accepted, still continues into the Church rather than stranding the caller', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockResolvedValue({
      kind: 'already-accepted',
      churchId: 'church-1',
    });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });
    selectActiveChurch.mockResolvedValue({ churchId: 'church-1' });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    await waitFor(() => {
      expect(selectActiveChurch).toHaveBeenCalledWith({
        churchId: 'church-1',
      });
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
  });

  it('shows an inline retryable failure and keeps Accept enabled', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockResolvedValue({
      kind: 'retryable-failure',
      reason: 'MINISTRY_ACCEPTANCE_FAILED',
    });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    expect(
      await screen.findByText(m.common_generic_error_title()),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeEnabled();
  });

  it.each([
    [
      'a server error',
      new AxiosError('boom', '500', undefined, undefined, {
        status: 500,
        data: {},
      } as never),
    ],
    ['no answer', new AxiosError('Network Error', 'ERR_NETWORK')],
  ])('when the accept request fails with %s, says so and keeps Accept usable (#1578)', async (_label, error) => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockRejectedValue(error);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.common_generic_error(),
    );
    expect(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeEnabled();
  });

  it('when the decline request fails, says so and keeps "Recusar convite" usable (#1578)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    declineMinistryInvitation.mockRejectedValue(
      new AxiosError('Network Error', 'ERR_NETWORK'),
    );

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();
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

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.common_generic_error(),
    );
    expect(
      screen.getByRole('button', {
        name: m.ministry_invitation_decline_confirm(),
      }),
    ).toBeEnabled();
  });

  it.each([
    [404, 'INVITATION_UNAVAILABLE'],
    [403, 'FORBIDDEN'],
  ])('on a %i %s, says to ask for a new invitation, with no sign-in, and disables Accept', async (status, code) => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    acceptMinistryInvitation.mockRejectedValue(refused({ status, code }));

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_accept(),
      }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      m.ministry_invitation_unavailable_signed_in_description(),
    );
    expect(within(alert).queryByText(/Entre com o login/)).toBeNull();
    expect(
      screen.getByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeDisabled();
  });

  it.each([
    [
      404,
      'INVITATION_UNAVAILABLE',
      () => m.ministry_invitation_unavailable_title(),
    ],
    [403, 'FORBIDDEN', () => m.ministry_invitation_wrong_login_title()],
  ])('on a decline refused with %i %s, says why and closes the confirmation', async (status, code, title) => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    declineMinistryInvitation.mockRejectedValue(refused({ status, code }));

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();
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

    expect(await screen.findByRole('alert')).toHaveTextContent(title());
    expect(screen.queryByText('server sentence')).toBeNull();
    expect(
      screen.queryByRole('button', {
        name: m.ministry_invitation_decline_confirm(),
      }),
    ).toBeNull();
  });

  it('requires explicit confirmation before declining, then continues Home with the declined result', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    declineMinistryInvitation.mockResolvedValue({ kind: 'declined' });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_decline(),
      }),
    );
    expect(declineMinistryInvitation).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        m.ministry_invitation_decline_notice_ministry_only({
          ministryName: 'Care',
        }),
      ),
    ).toBeVisible();

    await user.click(
      screen.getByRole('button', {
        name: m.ministry_invitation_decline_confirm(),
      }),
    );

    expect(declineMinistryInvitation).toHaveBeenCalledWith('invitation-1');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
    expect(leaveHomeNotice).toHaveBeenCalledWith({ invitationDeclined: true });
  });

  it.each([
    ['no Church at all', 'no_membership', m.ministry_invitation_logout()],
    [
      'several Churches and none chosen',
      'selection_required',
      m.invitation_declined_choose_church(),
    ],
  ] as const)('with %s, confirms the decline in place with one button home (#1575)', async (_label, gateStatus, buttonName) => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getActiveChurchStatus.mockResolvedValue({ status: gateStatus });
    getMinistryInvitationStatus.mockResolvedValue({
      ...REDEEMABLE,
      invitationKind: 'chained',
    });
    declineMinistryInvitation.mockResolvedValue({ kind: 'declined' });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();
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

    expect(
      await screen.findByText(
        m.invitation_declined_description({ churchName: 'St. Peter' }),
      ),
    ).toBeVisible();
    expect(screen.getByText(m.join_declined_title())).toBeVisible();
    expect(screen.getByRole('button', { name: buttonName })).toBeVisible();
    expect(router.state.location.pathname).toBe(
      '/app/invitations/ministry/invitation-1',
    );
  });

  it('from the in-place decline, "Escolher igreja" opens the Church lobby (#1575)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getActiveChurchStatus.mockResolvedValue({ status: 'selection_required' });
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    declineMinistryInvitation.mockResolvedValue({ kind: 'declined' });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();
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
    await user.click(
      await screen.findByRole('button', {
        name: m.invitation_declined_choose_church(),
      }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/select-church');
    });
  });

  it('cancels the decline confirmation without calling the API', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();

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

    expect(declineMinistryInvitation).not.toHaveBeenCalled();
    expect(
      await screen.findByRole('button', {
        name: m.ministry_invitation_decline(),
      }),
    ).toBeVisible();
  });

  it('warns that declining a chained invitation rejects both halves', async () => {
    getMinistryInvitationStatus.mockResolvedValue({
      ...REDEEMABLE,
      invitationKind: 'chained',
    });

    const { default: userEvent } = await import('@testing-library/user-event');
    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', {
        name: m.ministry_invitation_decline(),
      }),
    );

    expect(
      screen.getByText(m.ministry_invitation_decline_notice_chained()),
    ).toBeVisible();
  });

  it('shows an accepted invitation read-only: when, who invited, the Ministry, level and Roles, then Continuar', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue({
      ...ACCEPTED,
      // 23:30 on the 3rd in the Church Timezone, already the 4th in UTC.
      acceptedAt: '2026-03-04T02:30:00.000Z',
    });
    listActiveChurchOptions.mockResolvedValue({ churches: [CHURCH_OPTION] });
    selectActiveChurch.mockResolvedValue({ churchId: 'church-1' });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: m.ministry_invitation_accepted_on({ date: '03/03/2026' }),
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        m.ministry_invitation_accepted_from({
          inviterName: 'Paula Lima',
          ministryName: 'Recepção',
        }),
      ),
    ).toBeVisible();
    const terms = screen.getAllByRole('term').map((term) => term.textContent);
    expect(terms).toEqual([
      m.ministry_invitation_ministry_label(),
      m.ministry_invitation_accepted_joins_as(),
      m.ministry_invitation_roles_label(),
    ]);
    const values = screen
      .getAllByRole('definition')
      .map((value) => value.textContent);
    expect(values).toEqual([
      'Recepção',
      m.ministry_invitation_access_volunteer(),
      'PortaBoas-vindas',
    ]);
    expect(
      within(
        screen.getByRole('list', {
          name: m.ministry_invitation_roles_label(),
        }),
      )
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Porta', 'Boas-vindas']);
    expect(
      screen.queryByRole('button', { name: m.ministry_invitation_accept() }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: m.ministry_invitation_accepted_continue(),
      }),
    );

    await waitFor(() => {
      expect(selectActiveChurch).toHaveBeenCalledWith({
        churchId: 'church-1',
      });
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
  });

  it('says an accepted invitation came from Conta excluída once its sender deleted their account', async () => {
    getMinistryInvitationStatus.mockResolvedValue({
      ...ACCEPTED,
      inviterName: null,
    });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(
        m.ministry_invitation_accepted_from({
          inviterName: m.person_deleted_account(),
          ministryName: 'Recepção',
        }),
      ),
    ).toBeVisible();
    expect(screen.queryByText(/null/)).toBeNull();
  });

  it('says a volunteer acceptance granted no Roles rather than leaving the field empty', async () => {
    getMinistryInvitationStatus.mockResolvedValue({
      ...ACCEPTED,
      roleNames: [],
    });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(m.ministry_invitation_roles_label()),
    ).toBeVisible();
    expect(screen.getByText(m.ministry_invitation_roles_none())).toBeVisible();
  });

  it('shows an invitation accepted as leader without Roles', async () => {
    getMinistryInvitationStatus.mockResolvedValue({
      ...ACCEPTED,
      ministryAccessLevel: 'leader',
      roleNames: [],
    });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(m.ministry_invitation_accepted_leader()),
    ).toBeVisible();
    expect(
      screen.queryByText(m.ministry_invitation_roles_label()),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: m.ministry_invitation_accepted_continue(),
      }),
    ).toBeVisible();
  });

  it('shows a wrong login only the masked addressed email and a Log out that returns to the invitation', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue({
      kind: 'identity-mismatch',
      maskedEmail: 'e***@example.test',
    });
    // `/login`'s own beforeLoad redirects an already-authenticated visitor
    // straight back — signOut must clear the session getSession() reports,
    // same as the real authClient, or the redirect there bounces home.
    signOut.mockImplementation(({ fetchOptions }: SignOutOptions) => {
      getSession.mockResolvedValue({ data: null });
      fetchOptions.onSuccess();
    });

    const { router, container, queryClient } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();

    expect(
      await screen.findByText(
        m.ministry_invitation_wrong_login_description({
          maskedEmail: 'e***@example.test',
        }),
      ),
    ).toBeVisible();
    expect(container.textContent).not.toContain('existing-member@');
    expect(
      screen.queryByRole('button', { name: m.ministry_invitation_accept() }),
    ).toBeNull();
    const capabilityKey = ['caller-capabilities', 'u1', 'church-1'];
    queryClient.setQueryData(capabilityKey, { isChurchAdmin: true });

    await user.click(
      screen.getByRole('button', { name: m.ministry_invitation_logout() }),
    );

    await waitFor(() =>
      expect(queryClient.getQueryData(capabilityKey)).toBeUndefined(),
    );
    expect(signOut).toHaveBeenCalled();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(router.state.location.search).toEqual({
      redirect: '/app/invitations/ministry/invitation-1',
    });
    expect(acceptMinistryInvitation).not.toHaveBeenCalled();
    expect(declineMinistryInvitation).not.toHaveBeenCalled();
  });

  it('on an unavailable invitation, says to ask for a new one and offers Voltar, not Entrar', async () => {
    getMinistryInvitationStatus.mockResolvedValue({ kind: 'unavailable' });

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(
      await screen.findByText(
        'Ele pode ter expirado, sido cancelado ou já ter sido usado. Peça um novo convite a quem convidou você.',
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
  });

  it('on an unavailable invitation reached from another page, Voltar returns to that page', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue({ kind: 'unavailable' });

    const { router } = renderRoute({ initialPath: '/app/notifications' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/notifications');
    });
    await router.navigate({
      to: '/app/invitations/ministry/$invitationId',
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

  it('on an unavailable invitation opened directly, Voltar goes to Início', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockResolvedValue({ kind: 'unavailable' });

    const { router } = renderRoute({
      initialPath: '/app/invitations/ministry/invitation-1',
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: m.ministry_invitation_back() }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app');
    });
  });

  it('when the invitation cannot be read because of a server error, offers to try again and never calls it unavailable', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    getMinistryInvitationStatus.mockRejectedValue(
      refused({ status: 500, code: 'INTERNAL' }),
    );

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    // After the page's one retry of a server error.
    expect(
      await screen.findByText(m.common_generic_error(), {}, { timeout: 5000 }),
    ).toBeVisible();
    expect(
      screen.queryByText(
        m.ministry_invitation_unavailable_signed_in_description(),
      ),
    ).toBeNull();
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);
    await userEvent
      .setup()
      .click(
        screen.getByRole('button', { name: m.ministry_invitation_retry() }),
      );
    expect(
      await screen.findByText(
        m.ministry_invitation_title({ ministryName: 'Care' }),
      ),
    ).toBeVisible();
  });

  it('keeps throttling distinct from unavailable and lets the person retry', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const throttled = Object.assign(new Error('throttled'), {
      isAxiosError: true,
      response: { status: 429 },
    });
    getMinistryInvitationStatus
      .mockRejectedValueOnce(throttled)
      .mockResolvedValueOnce(REDEEMABLE);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });
    const user = userEvent.setup();

    expect(
      await screen.findByText(m.ministry_invitation_throttled_title()),
    ).toBeVisible();
    expect(
      screen.queryByText(m.ministry_invitation_unavailable_title()),
    ).toBeNull();

    await user.click(
      screen.getByRole('button', { name: m.ministry_invitation_retry() }),
    );

    expect(
      await screen.findByText(
        m.ministry_invitation_title({ ministryName: 'Care' }),
      ),
    ).toBeVisible();
  });

  it('renders the invitation in pt-BR from the catalog, with no gendered article before the Ministry name', async () => {
    getMinistryInvitationStatus.mockResolvedValue(REDEEMABLE);

    renderRoute({ initialPath: '/app/invitations/ministry/invitation-1' });

    expect(await screen.findByText('Convite para Care')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Aceitar' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Recusar' })).toBeVisible();
  });
});
