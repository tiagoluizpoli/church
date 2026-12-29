import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GetInvitation200 } from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const getInvitation = vi.fn();
const listInvitations = vi.fn();
const resendMinistryInvitation = vi.fn();
const revokeMinistryInvitation = vi.fn();
const resendChurchInvitation = vi.fn();
const revokeChurchInvitation = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  invitationsApi: {
    getInvitation: (...args: unknown[]) => getInvitation(...args),
    listInvitations: (...args: unknown[]) => listInvitations(...args),
    resendChurchInvitation: (...args: unknown[]) =>
      resendChurchInvitation(...args),
    revokeChurchInvitation: (...args: unknown[]) =>
      revokeChurchInvitation(...args),
  },
  adminApi: {
    resendMinistryInvitation: (...args: unknown[]) =>
      resendMinistryInvitation(...args),
    revokeMinistryInvitation: (...args: unknown[]) =>
      revokeMinistryInvitation(...args),
  },
  callerCapabilitiesApi: {
    getCallerCapabilities: (...args: unknown[]) =>
      getCallerCapabilities(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
  },
}));

// A small stand-in that still renders the real breadcrumb overrides the layout computes.
vi.mock('@/components/app-shell', () => ({
  AppShell: ({
    children,
    breadcrumbOverrides,
  }: ChildrenProps & {
    breadcrumbOverrides?: { segment: string; label: string | null }[];
  }) => (
    <>
      <div data-testid="breadcrumb-overrides">
        {JSON.stringify(breadcrumbOverrides ?? [])}
      </div>
      {children}
    </>
  ),
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

const MINISTRY_ID = '11111111-1111-4111-8111-111111111111';
const OFFER_ID = '22222222-2222-4222-8222-222222222222';

function invitation(
  overrides: Partial<GetInvitation200> = {},
): GetInvitation200 {
  return {
    kind: 'ministry',
    id: OFFER_ID,
    churchInvitationId: 'ci-1',
    ministryId: MINISTRY_ID,
    ministryName: 'Worship',
    email: 'ana@example.com',
    churchAccessLevel: 'admin',
    ministryAccessLevel: 'leader',
    roles: [
      { id: 'r1', name: 'Drums' },
      { id: 'r2', name: 'Singer' },
    ],
    invitedBy: { id: 'u9', name: 'Pastor Paulo' },
    createdAt: '2026-11-01T13:00:00Z',
    expiresAt: '2026-11-20T13:00:00Z',
    status: 'pending',
    displayStatus: 'pending',
    emailDelivery: { state: 'sent', sentAt: '2026-11-03T09:00:00Z' },
    lastSentAt: '2026-11-03T09:00:00Z',
    lastResentAt: '2026-11-03T09:00:00Z',
    canResend: true,
    canRevoke: true,
    ...overrides,
  };
}

function refusal(status: number, error = 'NOT_FOUND') {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data: { error, message: error },
  } as AxiosResponse);
}

function open(kind = 'ministry', id = OFFER_ID) {
  return renderRoute({
    initialPath: `/app/people/invitations/${kind}/${id}`,
    churchTimezone: 'UTC',
  });
}

/** The value shown for a fact label, or null when the fact is omitted. */
function fact(term: string): HTMLElement | null {
  const facts = screen.getByRole('region', {
    name: m.invitation_page_facts_label(),
  });
  const dt = within(facts).queryAllByText(term, { selector: 'dt' }).at(0);
  return (dt?.nextElementSibling as HTMLElement | null) ?? null;
}

beforeEach(() => {
  vi.clearAllMocks();
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
});

describe('Invitation page', () => {
  it('titles the page with the email and shows every fact of an open invitation to an admin', async () => {
    getInvitation.mockResolvedValue(invitation());
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'ana@example.com' }),
    ).toBeInTheDocument();
    expect(getInvitation).toHaveBeenCalledWith('ministry', OFFER_ID);
    expect(
      screen.getByText(m.invitations_status_pending()),
    ).toBeInTheDocument();
    const access = fact(m.invitations_column_grants());
    expect(access).toHaveTextContent(m.join_church_access_admin());
    expect(access).toHaveTextContent(
      `Worship · ${m.ministry_invitation_access_leader()}`,
    );
    expect(fact(m.ministry_invitation_roles_label())).toHaveTextContent(
      'DrumsSinger',
    );
    expect(fact(m.invitations_fact_inviter())).toHaveTextContent(
      'Pastor Paulo',
    );
    expect(fact(m.invitations_fact_created())).toHaveTextContent(
      '01/11/2026 13:00',
    );
    expect(fact(m.invitation_fact_expires())).toHaveTextContent(
      '20/11/2026 13:00',
    );
    expect(fact(m.invitations_fact_email())).toHaveTextContent(
      m.invitations_email_sent({ date: '03/11/2026 09:00' }),
    );
    expect(fact(m.invitation_fact_last_resent())).toHaveTextContent(
      '03/11/2026 09:00',
    );
    expect(fact(m.invitations_fact_closure())).toBeNull();
    expect(
      screen.getByRole('button', { name: m.invitations_resend() }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: m.invitations_revoke() }),
    ).toBeInTheDocument();
  });

  it('says "Expirou em" once the day has passed (#2063)', async () => {
    getInvitation.mockResolvedValue(invitation({ displayStatus: 'expired' }));
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(fact('Expirou em')).toHaveTextContent('20/11/2026 13:00');
    expect(fact(m.invitation_fact_expires())).toBeNull();
  });

  it.each([
    ['revoked', 'canceled'],
    ['accepted', 'accepted'],
    ['declined', 'rejected'],
  ] as const)('says nothing about expiry on a %s invitation (#2063)', async (displayStatus, status) => {
    getInvitation.mockResolvedValue(invitation({ status, displayStatus }));
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(fact(m.invitation_fact_expires())).toBeNull();
    expect(fact('Expirou em')).toBeNull();
  });

  it('says plainly when the email state is unknown and the invitation was never resent', async () => {
    getInvitation.mockResolvedValue(
      invitation({
        emailDelivery: { state: 'unavailable' },
        lastSentAt: null,
        lastResentAt: undefined,
      }),
    );
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(fact(m.invitations_fact_email())).toHaveTextContent(
      m.invitations_email_unavailable(),
    );
    // No resend, no line for one (#2063).
    expect(fact(m.invitation_fact_last_resent())).toBeNull();
  });

  it('never shows a leader the Church-wide access level, nor actions they cannot take', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    getInvitation.mockResolvedValue(
      invitation({
        churchInvitationId: undefined,
        churchAccessLevel: undefined,
        canResend: false,
        canRevoke: false,
      }),
    );
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(fact(m.invitations_column_grants())).not.toHaveTextContent(
      m.join_church_access_admin(),
    );
    expect(
      screen.queryByRole('button', { name: m.invitations_resend() }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: m.invitations_revoke() }),
    ).toBeNull();
  });

  it('shows a closed invitation read-only with who closed it, when and why', async () => {
    getInvitation.mockResolvedValue(
      invitation({
        status: 'canceled',
        displayStatus: 'revoked',
        closure: {
          actor: { id: 'u2', name: 'Ana Admin' },
          at: '2026-11-05T10:00:00Z',
          reason: 'manual',
        },
        canResend: false,
        canRevoke: false,
      }),
    );
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(fact(m.invitations_fact_closure())).toHaveTextContent(
      /Revogado por Ana Admin em 05\/11\/2026 10:00$/,
    );
    // How it ended comes before every other fact.
    expect(screen.getAllByRole('term')[0]).toHaveTextContent(
      m.invitations_fact_closure(),
    );
    expect(
      screen.getByText(m.invitations_status_revoked()),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: m.invitations_resend() }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: m.invitations_revoke() }),
    ).toBeNull();
  });

  it('names a sender and a closer who deleted their accounts as Conta excluída', async () => {
    getInvitation.mockResolvedValue(
      invitation({
        invitedBy: { id: null, name: null },
        status: 'canceled',
        displayStatus: 'revoked',
        closure: {
          actor: { id: null, name: null },
          at: '2026-11-05T10:00:00Z',
          reason: 'manual',
        },
        canResend: false,
        canRevoke: false,
      }),
    );
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    const inviter = fact(m.invitations_fact_inviter());
    expect(inviter).toHaveTextContent(m.person_deleted_account());
    expect(
      within(inviter as HTMLElement).getByText(m.person_deleted_account()),
    ).toHaveClass('text-muted-foreground');
    expect(within(inviter as HTMLElement).queryByRole('link')).toBeNull();
    expect(fact(m.invitations_fact_closure())).toHaveTextContent(
      /Revogado por Conta excluída em 05\/11\/2026 10:00$/,
    );
  });

  it('titles an invitation, and its breadcrumb, Conta excluída when its addressee deleted their account', async () => {
    getInvitation.mockResolvedValue(
      invitation({
        email: '',
        status: 'canceled',
        displayStatus: 'revoked',
        canResend: false,
        canRevoke: false,
      }),
    );
    open();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: m.person_deleted_account(),
      }),
    ).toBeVisible();
    expect(
      JSON.parse(
        screen.getByTestId('breadcrumb-overrides').textContent ?? '[]',
      ),
    ).toEqual(
      expect.arrayContaining([
        { segment: OFFER_ID, label: m.person_deleted_account() },
      ]),
    );
  });

  it('shows an invitation revoked at rollout as replaced by direct add, with no actor', async () => {
    getInvitation.mockResolvedValue(
      invitation({
        status: 'canceled',
        displayStatus: 'revoked',
        closure: {
          at: '2026-12-05T10:00:00Z',
          reason: 'replaced-by-direct-add',
        },
        canResend: false,
        canRevoke: false,
      }),
    );
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(fact(m.invitations_fact_closure())).toHaveTextContent(
      'Revogado em 05/12/2026 10:00 · Revogado: substituído por adição direta',
    );
    expect(fact(m.invitations_fact_closure())).not.toHaveTextContent(
      'replaced-by-direct-add',
    );
  });

  it('reads an accepted invitation back with who accepted and when', async () => {
    getInvitation.mockResolvedValue(
      invitation({
        status: 'accepted',
        displayStatus: 'accepted',
        closure: {
          actor: { id: 'u3', name: 'Ana' },
          at: '2026-11-04T08:00:00Z',
        },
        canResend: false,
        canRevoke: false,
      }),
    );
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(fact(m.invitations_fact_closure())).toHaveTextContent(
      m.invitations_accepted_by_on({ name: 'Ana', date: '04/11/2026 08:00' }),
    );
  });

  it('says plainly when a declined invitation recorded no closing facts', async () => {
    getInvitation.mockResolvedValue(
      invitation({
        kind: 'church',
        id: 'ci-old',
        status: 'rejected',
        displayStatus: 'declined',
        closure: {},
        canResend: false,
        canRevoke: false,
      }),
    );
    open('church', 'ci-old');

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    expect(getInvitation).toHaveBeenCalledWith('church', 'ci-old');
    expect(fact(m.invitations_fact_closure())).toHaveTextContent(
      m.invitations_closure_unavailable(),
    );
  });

  it('resends through the Ministry client and refetches the page in place', async () => {
    const user = userEvent.setup();
    // The read answers as the server would, before and after the resend.
    getInvitation.mockImplementation(async () =>
      invitation({
        lastResentAt: resendMinistryInvitation.mock.calls.length
          ? '2026-11-06T12:00:00Z'
          : undefined,
      }),
    );
    resendMinistryInvitation.mockResolvedValue({ id: OFFER_ID });
    open();

    await user.click(
      await screen.findByRole('button', { name: m.invitations_resend() }),
    );

    expect(resendMinistryInvitation).toHaveBeenCalledWith(
      MINISTRY_ID,
      OFFER_ID,
    );
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.invitations_resend_queued_toast({ email: 'ana@example.com' }),
      ),
    );
    await waitFor(() =>
      expect(fact(m.invitation_fact_last_resent())).toHaveTextContent(
        '06/11/2026 12:00',
      ),
    );
  });

  it.each([
    ['RESEND_COOLDOWN_ACTIVE', () => m.error_resend_cooldown_active()],
    ['RESEND_DAILY_CAP_EXCEEDED', () => m.error_resend_daily_cap_exceeded()],
  ])('reports a %s refusal', async (code, message) => {
    const user = userEvent.setup();
    getInvitation.mockResolvedValue(invitation());
    resendMinistryInvitation.mockRejectedValue(refusal(429, code));
    open();

    await user.click(
      await screen.findByRole('button', { name: m.invitations_resend() }),
    );
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(message()));
  });

  it('warns that revoking a Church Invitation takes its Ministry invitations with it, then shows it revoked in place', async () => {
    const user = userEvent.setup();
    const church = {
      kind: 'church' as const,
      id: 'ci-admin',
      ministryId: undefined,
      ministryName: undefined,
      ministryAccessLevel: undefined,
      roles: [],
    };
    getInvitation.mockImplementation(async () =>
      revokeChurchInvitation.mock.calls.length
        ? invitation({
            ...church,
            status: 'canceled',
            displayStatus: 'revoked',
            closure: {
              actor: { id: 'u1', name: 'Eu' },
              at: '2026-11-06T12:00:00Z',
              reason: 'manual',
            },
            canResend: false,
            canRevoke: false,
          })
        : invitation(church),
    );
    revokeChurchInvitation.mockResolvedValue(undefined);
    open('church', 'ci-admin');

    await user.click(
      await screen.findByRole('button', { name: m.invitations_revoke() }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(m.invitations_revoke_church_description());
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_revoke_confirm(),
      }),
    );

    expect(revokeChurchInvitation).toHaveBeenCalledWith('ci-admin');
    await waitFor(() =>
      expect(fact(m.invitations_fact_closure())).toHaveTextContent(
        m.invitations_revoked_by_on({ name: 'Eu', date: '06/11/2026 12:00' }),
      ),
    );
    expect(
      screen.queryByRole('button', { name: m.invitations_revoke() }),
    ).toBeNull();
  });

  it('keeps the cancel confirmation open while it is cancelling', async () => {
    const user = userEvent.setup();
    getInvitation.mockResolvedValue(invitation());
    revokeMinistryInvitation.mockReturnValue(new Promise(() => {}));
    open();

    await user.click(
      await screen.findByRole('button', { name: m.invitations_revoke() }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(m.invitations_revoke_description());
    await user.click(
      within(dialog).getByRole('button', {
        name: m.invitations_revoke_confirm(),
      }),
    );
    await within(dialog).findByRole('button', {
      name: m.invitations_revoking(),
    });
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeVisible();
  });

  it('invalidates the Convites list after an action', async () => {
    const user = userEvent.setup();
    getInvitation.mockResolvedValue(invitation());
    resendMinistryInvitation.mockResolvedValue({ id: OFFER_ID });
    const { queryClient } = open();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await user.click(
      await screen.findByRole('button', { name: m.invitations_resend() }),
    );

    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toContainEqual(['invitations', expect.any(String)]);
  });

  it('shows a centred not-found notice with a way back to Convites', async () => {
    getInvitation.mockRejectedValue(refusal(404));
    open();

    expect(
      await screen.findByRole('heading', {
        name: m.invitation_page_not_found(),
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: m.invitation_page_back() }),
    ).toHaveAttribute('href', '/app/people/invitations');
  });

  it('treats an unknown kind as not found without asking the server', async () => {
    open('people', 'x');

    expect(
      await screen.findByRole('heading', {
        name: m.invitation_page_not_found(),
      }),
    ).toBeInTheDocument();
    expect(getInvitation).not.toHaveBeenCalled();
  });

  it('shows skeletons while loading, and an error with a retry', async () => {
    const user = userEvent.setup();
    let fail: (error: Error) => void = () => undefined;
    getInvitation.mockImplementation(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    open();

    const busy = await screen.findByRole('status', {
      name: m.invitation_page_loading(),
    });
    await waitFor(() =>
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
    fail(new Error('network'));
    expect(
      await screen.findByText(m.invitation_page_load_failed()),
    ).toBeInTheDocument();
    getInvitation.mockResolvedValue(invitation());
    await user.click(
      screen.getByRole('button', { name: m.invitations_retry() }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ana@example.com' }),
    ).toBeInTheDocument();
  });

  it('labels the breadcrumb with the email and hides the kind segment', async () => {
    getInvitation.mockResolvedValue(invitation());
    open();

    await screen.findByRole('heading', { level: 1, name: 'ana@example.com' });
    const overrides = JSON.parse(
      screen.getByTestId('breadcrumb-overrides').textContent ?? '[]',
    );
    expect(overrides).toEqual(
      expect.arrayContaining([
        { segment: 'ministry', label: null },
        { segment: OFFER_ID, label: 'ana@example.com' },
      ]),
    );
  });

  it('refuses a plain member with the no-access state and shows none of the invitation', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ hasVolunteerMembership: true }),
    );
    getInvitation.mockRejectedValue(refusal(403, 'FORBIDDEN'));
    open();

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(screen.queryByText('ana@example.com')).toBeNull();
  });
});
