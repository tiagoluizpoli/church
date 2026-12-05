import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetCallerCapabilities200,
  ListInvitations200,
  ListInvitations200ItemsItem,
  ListInvitations200Options,
} from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const listInvitations = vi.fn();
const resendMinistryInvitation = vi.fn();
const revokeMinistryInvitation = vi.fn();
const resendChurchInvitation = vi.fn();
const revokeChurchInvitation = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  invitationsApi: {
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

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

function row(
  overrides: Partial<ListInvitations200ItemsItem>,
): ListInvitations200ItemsItem {
  return {
    kind: 'ministry',
    id: 'mi-1',
    ministryId: '11111111-1111-4111-8111-111111111111',
    ministryName: 'Worship',
    email: 'ana@example.com',
    ministryAccessLevel: 'volunteer',
    roles: [{ id: 'r1', name: 'Singer' }],
    invitedBy: { id: 'u9', name: 'Pastor Paulo' },
    createdAt: '2026-11-01T13:00:00Z',
    expiresAt: '2026-11-20T13:00:00Z',
    status: 'pending',
    displayStatus: 'pending',
    emailDelivery: { state: 'unavailable' },
    lastSentAt: null,
    canResend: false,
    canRevoke: false,
    ...overrides,
  };
}

const ADMIN_OPTIONS: ListInvitations200Options = {
  ministries: [
    { id: 'm-kids', name: 'Kids' },
    { id: '11111111-1111-4111-8111-111111111111', name: 'Worship' },
  ],
  invitedAs: ['admin', 'leader', 'volunteer'],
};
const LEADER_OPTIONS: ListInvitations200Options = {
  ministries: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Worship' }],
  invitedAs: ['leader', 'volunteer'],
};

const NO_COUNTS = { pending: 0, expired: 0, closed: 0 };

function page(
  items: ListInvitations200ItemsItem[],
  extra: Partial<ListInvitations200> = {},
): ListInvitations200 {
  return { items, counts: NO_COUNTS, options: ADMIN_OPTIONS, ...extra };
}

function signInAs(capabilities: GetCallerCapabilities200) {
  getCallerCapabilities.mockResolvedValue(capabilities);
}

function renderInvitations(initialPath = '/app/people/invitations') {
  return renderRoute({ initialPath, churchTimezone: 'UTC' });
}

// Both layouts render in jsdom; the card list is the one with list semantics.
async function cardList() {
  return screen.findByRole('list', { name: m.invitations_list_label() });
}

async function rows() {
  const list = await screen.findByRole('list', {
    name: m.invitations_list_label(),
  });
  return within(list).getAllByRole('listitem');
}

/** Opens a mobile card's Detalhes toggle. */
async function expandCard(card: HTMLElement) {
  await userEvent.click(
    within(card).getByRole('button', { name: m.invitations_details() }),
  );
}

/** Opens the ⋯ menu of an invitation's mobile card. */
async function openMenu(email: string) {
  await userEvent.click(
    await within(await cardList()).findByRole('button', {
      name: m.invitations_actions_label({ email }),
    }),
  );
}

/** The description paired with a term of an expanded details list, or null when the fact is omitted. */
function definition(scope: HTMLElement, term: string): HTMLElement | null {
  const dt = within(scope).queryAllByText(term, { selector: 'dt' }).at(0);
  return (dt?.nextElementSibling as HTMLElement | null) ?? null;
}

function desktopRow(email: string) {
  return screen
    .getAllByRole('row')
    .find((r) => r.textContent?.includes(email)) as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  signInAs(callerCapabilitiesFixture({ isChurchAdmin: true }));
});

describe('Invitations page', () => {
  it('shows a skeleton on first load, then keeps the data during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    listInvitations.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = renderInvitations();

    const busy = await screen.findByRole('status', {
      name: m.invitations_loading(),
    });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    listInvitations.mockReturnValue(new Promise(() => undefined));
    release(page([row({})]));
    expect(await rows()).toHaveLength(1);
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() => expect(listInvitations).toHaveBeenCalledTimes(2));
    expect(await rows()).toHaveLength(1);
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('retains delivery and closure evidence in the desktop row and labels creation accurately', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({
          status: 'canceled',
          displayStatus: 'closed',
          createdAt: '2026-11-01T13:00:00Z',
          lastSentAt: '2026-11-03T15:00:00Z',
          emailDelivery: { state: 'failed' },
          closure: {
            actor: { id: 'u2', name: 'Bia' },
            at: '2026-11-02T10:00:00Z',
            reason: 'manual',
          },
        }),
      ]),
    );
    renderInvitations();
    await rows();
    const tableRow = desktopRow('ana@example.com');
    expect(
      screen.queryByRole('columnheader', { name: 'Criado em' }),
    ).not.toBeInTheDocument();
    expect(tableRow).not.toHaveTextContent(m.invitations_email_failed());
    await userEvent.click(
      within(tableRow).getByRole('button', {
        name: m.invitations_expand_label({ email: 'ana@example.com' }),
      }),
    );
    const table = screen.getByRole('grid', {
      name: m.invitations_list_label(),
    });
    expect(definition(table, m.invitations_fact_created())).toHaveTextContent(
      '01/11/2026 13:00',
    );
    expect(table).not.toHaveTextContent('03/11/2026 15:00');
    expect(definition(table, m.invitations_fact_email())).toHaveTextContent(
      m.invitations_email_failed(),
    );
    expect(definition(table, m.invitations_fact_closure())).toHaveTextContent(
      `${m.invitations_revoked_by_on({ name: 'Bia', date: '02/11/2026 10:00' })} · ${m.invitations_revoke_reason_manual()}`,
    );
  });

  it('drops cached rows when a refetch fails', async () => {
    listInvitations
      .mockResolvedValueOnce(page([row({})]))
      .mockRejectedValueOnce(new Error('refused'));
    const { queryClient } = renderInvitations();
    await rows();
    await queryClient.invalidateQueries({ queryKey: ['invitations'] });
    expect(await screen.findByText(m.invitations_load_failed())).toBeVisible();
    expect(
      screen.queryByRole('list', { name: m.invitations_list_label() }),
    ).not.toBeInTheDocument();
  });

  it('shows Pendentes and Expirados counts and offers the three statuses, Pendente and Expirado chosen', async () => {
    listInvitations.mockResolvedValue(
      page([], {
        counts: { ...NO_COUNTS, pending: 8, expired: 3, closed: 4 },
      }),
    );
    const user = userEvent.setup();
    renderInvitations();
    expect(
      await screen.findByTestId('invitations-pending-chip'),
    ).toHaveTextContent('8');
    expect(screen.getByTestId('invitations-expired-chip')).toHaveTextContent(
      '3',
    );
    expect(screen.queryByTestId('invitations-closed-chip')).toBeNull();
    const status = screen.getByRole('combobox', {
      name: m.invitations_filter_status(),
    });
    expect(status).toHaveTextContent(
      `${m.invitations_status_pending()}, ${m.invitations_status_expired()}`,
    );
    await user.click(status);
    // base-ui opens the Select in an animation frame after mousedown, so the option can mount after the click resolves.
    await screen.findByRole('listbox');
    expect(
      screen
        .getAllByRole('option')
        .map((option) => [
          option.textContent,
          option.getAttribute('aria-selected'),
        ]),
    ).toEqual([
      [m.invitations_status_pending(), 'true'],
      [m.invitations_status_expired(), 'true'],
      [m.invitations_status_closed(), 'false'],
    ]);
    expect(listInvitations).toHaveBeenLastCalledWith({});
  });

  it('lists offers with Ministry, Roles, inviter, dates and delivery facts for an admin without a Volunteer profile', async () => {
    listInvitations.mockResolvedValue({
      counts: NO_COUNTS,
      options: ADMIN_OPTIONS,
      items: [
        row({
          emailDelivery: { state: 'sent', sentAt: '2026-11-01T13:05:00Z' },
          roles: [
            { id: 'r1', name: 'Singer' },
            { id: 'r2', name: 'Drums' },
          ],
        }),
        row({
          kind: 'church',
          id: 'ci-1',
          email: 'chief@example.com',
          ministryId: undefined,
          ministryName: undefined,
          ministryAccessLevel: undefined,
          churchAccessLevel: 'admin',
          roles: [],
          emailDelivery: { state: 'failed' },
        }),
      ],
    } satisfies ListInvitations200);

    renderInvitations();

    const [first, second] = await rows();
    await expandCard(first);
    await expandCard(second);
    expect(first).toHaveTextContent('ana@example.com');
    expect(first).toHaveTextContent('Worship');
    expect(first).toHaveTextContent(m.ministry_invitation_access_volunteer());
    const roles = definition(first, m.ministry_invitation_roles_label());
    expect(
      within(roles as HTMLElement).getByText('Singer'),
    ).toBeInTheDocument();
    expect(within(roles as HTMLElement).getByText('Drums')).toBeInTheDocument();
    expect(definition(first, m.invitations_fact_inviter())).toHaveTextContent(
      'Pastor Paulo',
    );
    expect(definition(first, m.invitations_fact_email())).toHaveTextContent(
      m.invitations_email_sent({ date: '01/11/2026 13:05' }),
    );
    expect(second).toHaveTextContent('chief@example.com');
    expect(second).toHaveTextContent(m.join_church_access_admin());
    expect(definition(second, m.invitations_fact_email())).toHaveTextContent(
      m.invitations_email_failed(),
    );
    expect(
      definition(second, m.ministry_invitation_roles_label()),
    ).not.toBeInTheDocument();
    expect(listInvitations).toHaveBeenCalledWith({});
  });

  it('keeps secondary facts behind a toggle on the mobile card and omits unavailable ones', async () => {
    listInvitations.mockResolvedValue(
      page([row({ canResend: true, roles: [] })]),
    );

    renderInvitations();

    const [card] = await rows();
    const toggle = within(card).getByRole('button', {
      name: m.invitations_details(),
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(card).not.toHaveTextContent('Pastor Paulo');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(definition(card, m.invitations_fact_inviter())).toHaveTextContent(
      'Pastor Paulo',
    );
    expect(definition(card, m.invitations_fact_created())).toHaveTextContent(
      '01/11/2026 13:00',
    );
    for (const omitted of [
      m.invitations_fact_email(),
      m.invitations_fact_closure(),
      m.ministry_invitation_roles_label(),
    ]) {
      expect(definition(card, omitted)).not.toBeInTheDocument();
    }
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(card).not.toHaveTextContent('Pastor Paulo');
    // Actions live in the menu, not as buttons in the card body.
    expect(
      within(card).queryByRole('button', { name: m.invitations_resend() }),
    ).not.toBeInTheDocument();
  });

  it('shows one line per invitation on desktop and expands its facts as child rows', async () => {
    listInvitations.mockResolvedValue(
      page([row({ canResend: true, canRevoke: true })]),
    );

    renderInvitations();

    await rows();
    expect(
      screen.getAllByRole('columnheader').map((header) => header.textContent),
    ).toEqual([
      'Convite',
      'Convidado para',
      'Situação',
      'Expira em ou encerrado em',
      'Ações',
    ]);
    for (const gone of [
      'Convidado por',
      'Criado em',
      m.invitations_details(),
    ]) {
      expect(
        screen.queryByRole('columnheader', { name: gone }),
      ).not.toBeInTheDocument();
    }
    const main = desktopRow('ana@example.com');
    const cells = within(main)
      .getAllByRole('rowheader')
      .concat(within(main).getAllByRole('gridcell'));
    expect(cells).toHaveLength(5);
    expect(
      within(main).getByText(m.invitations_status_pending()),
    ).toBeInTheDocument();
    expect(within(main).getByText('Worship · Voluntário')).toBeInTheDocument();
    expect(main).toHaveTextContent('20/11/2026 13:00');
    expect(main).not.toHaveTextContent('Singer');
    expect(main).not.toHaveTextContent('Pastor Paulo');
    const toggle = within(main).getByRole('button', {
      name: m.invitations_expand_label({ email: 'ana@example.com' }),
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const rowCount = screen.getAllByRole('row').length;

    await userEvent.click(toggle);

    expect(
      within(desktopRow('ana@example.com')).getByRole('button', {
        name: m.invitations_collapse_label({ email: 'ana@example.com' }),
      }),
    ).toHaveAttribute('aria-expanded', 'true');
    const table = screen.getByRole('grid', {
      name: m.invitations_list_label(),
    });
    expect(screen.getAllByRole('row')).toHaveLength(rowCount + 1);
    // One child row spanning every column holds the facts, with no dividers of its own.
    expect(definition(table, m.invitations_fact_inviter())).toHaveTextContent(
      'Pastor Paulo',
    );
    const roles = definition(table, m.ministry_invitation_roles_label());
    expect(
      within(roles as HTMLElement).getByText('Singer'),
    ).toBeInTheDocument();
    const detailsRow = (roles as HTMLElement).closest('tr') as HTMLElement;
    const detailCells = detailsRow.querySelectorAll('td, th');
    expect(detailCells).toHaveLength(1);
    expect(detailCells[0]).toHaveAttribute('colspan', '5');
    expect(
      within(desktopRow('ana@example.com'))
        .getByRole('button', {
          name: m.invitations_collapse_label({ email: 'ana@example.com' }),
        })
        .getAttribute('aria-controls'),
    ).toBe(detailsRow.querySelector('dl')?.id);

    await userEvent.click(
      within(desktopRow('ana@example.com')).getByRole('button', {
        name: m.invitations_collapse_label({ email: 'ana@example.com' }),
      }),
    );
    expect(screen.getAllByRole('row')).toHaveLength(rowCount);
  });

  it('dates open rows by their expiry and closed rows by when they closed, naming what each invites to', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({
          id: 'mi-late',
          email: 'late@example.com',
          displayStatus: 'expired',
          expiresAt: '2026-10-30T09:00:00Z',
        }),
        row({
          id: 'mi-open',
          email: 'open@example.com',
          ministryAccessLevel: 'leader',
          expiresAt: '2026-11-20T13:00:00Z',
        }),
        row({
          kind: 'church',
          id: 'ci-gone',
          email: 'gone@example.com',
          ministryId: undefined,
          ministryName: undefined,
          ministryAccessLevel: undefined,
          churchAccessLevel: 'admin',
          status: 'canceled',
          displayStatus: 'closed',
          expiresAt: '2026-11-25T13:00:00Z',
          closure: { at: '2026-10-15T18:30:00Z' },
        }),
        row({
          id: 'mi-old',
          email: 'old@example.com',
          status: 'rejected',
          displayStatus: 'closed',
          expiresAt: '2026-11-26T13:00:00Z',
        }),
      ]),
    );

    renderInvitations();

    await rows();
    const cellsOf = (email: string) =>
      within(desktopRow(email))
        .getAllByRole('rowheader')
        .concat(within(desktopRow(email)).getAllByRole('gridcell'))
        .slice(1, 4)
        .map((cell) => cell.textContent);
    expect(cellsOf('late@example.com')).toEqual([
      'Worship · Voluntário',
      'Expirado',
      '30/10/2026 09:00',
    ]);
    expect(cellsOf('open@example.com')).toEqual([
      'Worship · Líder do ministério',
      'Pendente',
      '20/11/2026 13:00',
    ]);
    expect(cellsOf('gone@example.com')).toEqual([
      'Administrador',
      'Encerrado',
      '15/10/2026 18:30',
    ]);
    // A close time that was never recorded shows no date, never the expiry.
    expect(cellsOf('old@example.com')).toEqual([
      'Worship · Voluntário',
      'Encerrado',
      '',
    ]);
  });

  it('puts the allowed actions in a ⋯ menu on the desktop row, and none when nothing applies', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({ canResend: true }),
        row({ id: 'mi-2', email: 'bia@example.com' }),
      ]),
    );

    renderInvitations();

    await rows();
    expect(
      within(desktopRow('bia@example.com')).queryByRole('button', {
        name: m.invitations_actions_label({ email: 'bia@example.com' }),
      }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(desktopRow('ana@example.com')).getByRole('button', {
        name: m.invitations_actions_label({ email: 'ana@example.com' }),
      }),
    );
    expect(
      await screen.findByRole('menuitem', { name: m.invitations_resend() }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: m.invitations_revoke() }),
    ).not.toBeInTheDocument();
  });

  it('badges an expired offer, and never calls an unknown delivery sent', async () => {
    listInvitations.mockResolvedValue({
      options: ADMIN_OPTIONS,
      items: [
        row({
          displayStatus: 'expired',
          emailDelivery: { state: 'unavailable' },
        }),
        row({ id: 'mi-2', emailDelivery: { state: 'pending' } }),
      ],
    });

    renderInvitations();

    const [expired, queued] = await rows();
    await expandCard(expired);
    await expandCard(queued);
    expect(expired).toHaveTextContent(m.invitations_expired_badge());
    expect(expired).not.toHaveTextContent(m.invitations_email_unavailable());
    expect(expired).not.toHaveTextContent(
      m.invitations_email_sent({ date: '' }),
    );
    expect(queued).not.toHaveTextContent(m.invitations_expired_badge());
    expect(queued).toHaveTextContent(m.invitations_email_pending());
  });

  it('shows a leader-level row read-only and a zero-Role offer honestly', async () => {
    signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));
    listInvitations.mockResolvedValue(
      page([row({ ministryAccessLevel: 'leader', roles: [] })], {
        options: LEADER_OPTIONS,
      }),
    );

    renderInvitations();

    const [only] = await rows();
    await expandCard(only);
    expect(only).toHaveTextContent('Worship · Líder do ministério');
    expect(
      definition(only, m.ministry_invitation_roles_label()),
    ).not.toBeInTheDocument();
    expect(
      within(only).queryByRole('button', {
        name: m.invitations_actions_label({ email: 'ana@example.com' }),
      }),
    ).not.toBeInTheDocument();
  });

  it('refuses a plain member with the no-access state and never asks for the list', async () => {
    signInAs(callerCapabilitiesFixture({ hasVolunteerMembership: true }));

    renderInvitations();

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(listInvitations).not.toHaveBeenCalled();
  });

  it('says in Portuguese that nothing is pending', async () => {
    listInvitations.mockResolvedValue(page([]));

    renderInvitations();

    expect(
      (
        await screen.findByText(
          'Nenhum convite pendente. Convites oferecem acesso à igreja ou a um ministério.',
        )
      ).closest('[role="status"]'),
    ).not.toBeNull();
  });

  it('shows a loading state, then recovers from an error with retry', async () => {
    listInvitations.mockRejectedValueOnce(new Error('boom'));
    listInvitations.mockResolvedValueOnce(page([row({})]));
    const user = userEvent.setup();

    renderInvitations();

    expect(await screen.findByText(m.invitations_load_failed())).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: m.invitations_retry() }),
    );
    expect(await rows()).toHaveLength(1);
  });

  it('loads the next page with the cursor and appends it without duplicating', async () => {
    listInvitations.mockResolvedValueOnce(
      page([row({ id: 'mi-1' })], { nextCursor: 'cursor-2' }),
    );
    listInvitations.mockResolvedValueOnce(
      page([row({ id: 'mi-2', email: 'bia@example.com' })]),
    );
    const user = userEvent.setup();

    renderInvitations();
    await rows();
    await user.click(
      screen.getByRole('button', { name: m.invitations_load_more() }),
    );

    expect(
      await within(await cardList()).findByText('bia@example.com'),
    ).toBeVisible();
    expect(listInvitations).toHaveBeenLastCalledWith({ cursor: 'cursor-2' });
    expect(await rows()).toHaveLength(2);
    expect(
      screen.queryByRole('button', { name: m.invitations_load_more() }),
    ).not.toBeInTheDocument();
  });

  it('keeps the loaded rows and offers retry when a later page fails', async () => {
    listInvitations.mockResolvedValueOnce(
      page([row({})], { nextCursor: 'cursor-2' }),
    );
    listInvitations.mockRejectedValueOnce(new Error('boom'));
    listInvitations.mockResolvedValueOnce(
      page([row({ id: 'mi-2', email: 'bia@example.com' })]),
    );
    const user = userEvent.setup();

    renderInvitations();
    await rows();
    await user.click(
      screen.getByRole('button', { name: m.invitations_load_more() }),
    );

    expect(await screen.findByText(m.invitations_load_failed())).toBeVisible();
    expect(await rows()).toHaveLength(1);
    const retry = screen.getByRole('button', { name: m.invitations_retry() });
    expect(retry).toHaveClass('min-h-11');
    await user.click(retry);
    expect(
      await within(await cardList()).findByText('bia@example.com'),
    ).toBeVisible();
    expect(await rows()).toHaveLength(2);
  });
});

describe('Invitations filters and history', () => {
  it('loads valid filters from the URL', async () => {
    listInvitations.mockResolvedValue(page([]));
    renderInvitations(
      '/app/people/invitations?status=closed,expired&email=ana%40example.com&ministryId=11111111-1111-4111-8111-111111111111&invitedAs=leader',
    );
    await waitFor(() =>
      expect(listInvitations).toHaveBeenCalledWith({
        status: 'expired,closed',
        email: 'ana@example.com',
        ministryId: '11111111-1111-4111-8111-111111111111',
        invitedAs: 'leader',
      }),
    );
    expect(
      screen.getByRole('searchbox', { name: m.invitations_filter_email() }),
    ).toHaveValue('ana@example.com');
  });

  it.each([
    'pending,expired',
    'expired,pending,expired',
  ])('keeps the default status %j off the request', async (status) => {
    listInvitations.mockResolvedValue(page([]));
    renderInvitations(`/app/people/invitations?status=${status}`);
    await waitFor(() => expect(listInvitations).toHaveBeenCalledWith({}));
  });

  it.each([
    'bad',
    'accepted',
    'any',
    'pending,revoked',
  ])('ignores the malformed status %j', async (status) => {
    listInvitations.mockResolvedValue(page([]));
    renderInvitations(`/app/people/invitations?status=${status}`);
    await waitFor(() => expect(listInvitations).toHaveBeenCalledWith({}));
  });

  it('ignores malformed URL filters', async () => {
    listInvitations.mockResolvedValue(page([]));
    renderInvitations(
      '/app/people/invitations?status=bad&email=%20%20&ministryId=bad&invitedAs=bad',
    );
    await waitFor(() => expect(listInvitations).toHaveBeenCalledWith({}));
    expect(
      (await screen.findByText(m.invitations_empty())).closest(
        '[role="status"]',
      ),
    ).not.toBeNull();
  });

  it('says nothing is open, with one invitation action, when the default view is empty', async () => {
    listInvitations.mockResolvedValue(page([]));
    renderInvitations();
    expect(
      (await screen.findByText(m.invitations_empty())).closest(
        '[role="status"]',
      ),
    ).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: m.invitations_clear_filters() }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: m.invitations_invite_open() }),
    ).toHaveLength(1);
  });

  it('treats a status choice with no match as a filtered-empty result', async () => {
    listInvitations.mockResolvedValue(page([]));
    renderInvitations('/app/people/invitations?status=closed');
    expect(
      (await screen.findByText(m.invitations_empty_filtered())).closest(
        '[role="status"]',
      ),
    ).not.toBeNull();
    expect(screen.queryByText(m.invitations_empty())).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: m.invitations_clear_filters() }),
    ).toBeVisible();
  });

  async function pick(label: string, option: string) {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: label }));
    await user.click(await screen.findByRole('option', { name: option }));
  }

  /** Toggles one status in the multi-choice filter, then closes it. */
  async function toggleStatus(option: string) {
    await pick(m.invitations_filter_status(), option);
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
    );
  }

  it('adds and removes statuses, keeps one chosen, and round-trips them through the URL', async () => {
    listInvitations.mockResolvedValue(page([row({})]));
    const { router } = renderInvitations();
    await rows();

    await toggleStatus(m.invitations_status_closed());
    await vi.waitFor(() =>
      expect(listInvitations).toHaveBeenLastCalledWith({
        status: 'pending,expired,closed',
      }),
    );
    expect(router.state.location.search).toEqual({
      status: 'pending,expired,closed',
    });

    await toggleStatus(m.invitations_status_pending());
    await toggleStatus(m.invitations_status_expired());
    await vi.waitFor(() =>
      expect(listInvitations).toHaveBeenLastCalledWith({ status: 'closed' }),
    );
    expect(router.state.location.search).toEqual({ status: 'closed' });

    // The last chosen status stays: the filter never sends an empty set.
    const calls = listInvitations.mock.calls.length;
    await toggleStatus(m.invitations_status_closed());
    expect(router.state.location.search).toEqual({ status: 'closed' });
    expect(listInvitations).toHaveBeenCalledTimes(calls);

    // Back to the default: it leaves the URL and the request.
    await toggleStatus(m.invitations_status_pending());
    await toggleStatus(m.invitations_status_expired());
    await toggleStatus(m.invitations_status_closed());
    await vi.waitFor(() =>
      expect(listInvitations).toHaveBeenLastCalledWith({}),
    );
    expect(router.state.location.search).toEqual({});
  });

  it('offers admins every picker and sends a combined filter set, restarting at the first page', async () => {
    listInvitations.mockResolvedValueOnce(
      page([row({})], { nextCursor: 'cursor-2' }),
    );
    listInvitations.mockResolvedValue(page([]));
    const user = userEvent.setup();

    renderInvitations();
    await rows();
    await toggleStatus(m.invitations_status_closed());
    await pick(m.invitations_filter_ministry(), 'Worship');
    await pick(m.invitations_filter_invited_as(), m.join_church_access_admin());
    await user.type(
      screen.getByRole('searchbox', { name: m.invitations_filter_email() }),
      'ANA',
    );

    await vi.waitFor(() =>
      expect(listInvitations).toHaveBeenLastCalledWith({
        status: 'pending,expired,closed',
        ministryId: '11111111-1111-4111-8111-111111111111',
        invitedAs: 'admin',
        email: 'ANA',
      }),
    );
    for (const call of listInvitations.mock.calls.slice(1)) {
      expect(call[0]).not.toHaveProperty('cursor');
    }
  });

  it('shows the Ministry picker to a leader of two Ministries only, with just leader and volunteer grants', async () => {
    signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));
    listInvitations.mockResolvedValue(
      page([row({})], { options: LEADER_OPTIONS }),
    );

    const { unmount } = renderInvitations();
    await rows();
    expect(
      screen.queryByRole('combobox', { name: m.invitations_filter_ministry() }),
    ).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('combobox', { name: m.invitations_filter_invited_as() }),
    );
    // The list opens a frame later; without it this absence check is vacuous.
    await screen.findByRole('listbox');
    expect(
      screen.queryByRole('option', { name: m.join_church_access_admin() }),
    ).not.toBeInTheDocument();
    unmount();

    listInvitations.mockResolvedValue(
      page([row({})], {
        options: { ...LEADER_OPTIONS, ministries: ADMIN_OPTIONS.ministries },
      }),
    );
    renderInvitations();
    expect(
      await screen.findByRole('combobox', {
        name: m.invitations_filter_ministry(),
      }),
    ).toBeVisible();
  });

  it('distinguishes nothing open from a filtered-empty result and clears every filter', async () => {
    listInvitations.mockResolvedValue(page([]));
    const user = userEvent.setup();

    renderInvitations();
    expect(
      (await screen.findByText(m.invitations_empty())).closest(
        '[role="status"]',
      ),
    ).not.toBeNull();

    await toggleStatus(m.invitations_status_closed());
    await pick(m.invitations_filter_invited_as(), m.join_church_access_admin());
    expect(
      (await screen.findByText(m.invitations_empty_filtered())).closest(
        '[role="status"]',
      ),
    ).not.toBeNull();
    await user.click(
      screen.getByRole('button', { name: m.invitations_clear_filters() }),
    );
    await vi.waitFor(() =>
      expect(listInvitations).toHaveBeenLastCalledWith({}),
    );
    expect(await screen.findByText(m.invitations_empty())).toBeVisible();
  });

  it('shows closure actor, time and reason where recorded and says plainly when they are not', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({
          id: 'b',
          status: 'rejected',
          displayStatus: 'closed',
          closure: { at: '2026-11-02T11:00:00Z', reason: 'Moved away' },
        }),
        row({ id: 'c', status: 'rejected', displayStatus: 'closed' }),
        row({ id: 'd', status: 'canceled', displayStatus: 'closed' }),
      ]),
    );

    renderInvitations();

    const [linkDecline, legacyDecline, revoked] = await rows();
    for (const card of [linkDecline, legacyDecline, revoked]) {
      await expandCard(card);
    }
    expect(linkDecline).toHaveTextContent(
      m.invitations_declined_link_on({ date: '02/11/2026 11:00' }),
    );
    expect(linkDecline).toHaveTextContent(
      m.invitations_closure_reason({ reason: 'Moved away' }),
    );
    expect(legacyDecline).not.toHaveTextContent(
      m.invitations_closure_unavailable(),
    );
    expect(revoked).not.toHaveTextContent(m.invitations_closure_unavailable());
    for (const card of [linkDecline, legacyDecline, revoked]) {
      expect(card).toHaveTextContent('Encerrado');
    }
  });
});

function refusal(status: number, error: string) {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data: { error, message: error },
  } as AxiosResponse);
}

describe('Invitations resend', () => {
  const resendItem = async (email: string) => {
    await openMenu(email);
    return screen.findByRole('menuitem', { name: m.invitations_resend() });
  };

  it('offers Resend only on rows the server allows, including an expired offer whose email failed', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({
          id: 'mi-failed',
          email: 'failed@example.com',
          displayStatus: 'expired',
          emailDelivery: { state: 'failed' },
          canResend: true,
        }),
        row({ id: 'mi-leader', email: 'leader@example.com', canResend: false }),
        row({
          kind: 'church',
          id: 'ci-admin',
          email: 'admin@example.com',
          ministryId: undefined,
          ministryName: undefined,
          ministryAccessLevel: undefined,
          churchAccessLevel: 'admin',
          canResend: false,
        }),
      ]),
    );

    renderInvitations();

    const [failed, leader, church] = await rows();
    const menuName = (email: string) => ({
      name: m.invitations_actions_label({ email }),
    });
    expect(
      within(failed).getByRole('button', menuName('failed@example.com')),
    ).toBeInTheDocument();
    expect(
      within(leader).queryByRole('button', menuName('leader@example.com')),
    ).not.toBeInTheDocument();
    expect(
      within(church).queryByRole('button', menuName('admin@example.com')),
    ).not.toBeInTheDocument();
    await openMenu('failed@example.com');
    expect(
      await screen.findByRole('menuitem', { name: m.invitations_resend() }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: m.invitations_revoke() }),
    ).not.toBeInTheDocument();
  });

  it('resends a Church row through the Church client by its id and refetches', async () => {
    const user = userEvent.setup();
    listInvitations.mockResolvedValue(
      page([
        row({
          kind: 'church',
          id: 'ci-1',
          ministryId: undefined,
          email: 'admin@example.com',
          canResend: true,
        }),
      ]),
    );
    resendChurchInvitation.mockResolvedValue({ id: 'ci-1' });

    renderInvitations();
    await user.click(await resendItem('admin@example.com'));

    expect(resendChurchInvitation).toHaveBeenCalledWith('ci-1');
    expect(resendMinistryInvitation).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.invitations_resend_queued_toast({ email: 'admin@example.com' }),
      ),
    );
  });

  it('resends through the Ministry client once, reports a queued email and refetches the current filters', async () => {
    const user = userEvent.setup();
    listInvitations.mockResolvedValue(page([row({ canResend: true })]));
    let finish: (value: unknown) => void = () => {};
    resendMinistryInvitation.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    renderInvitations();
    await user.click(await resendItem('ana@example.com'));

    expect(resendMinistryInvitation).toHaveBeenCalledTimes(1);
    await openMenu('ana@example.com');
    const button = await screen.findByRole('menuitem', {
      name: m.invitations_resending(),
    });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(resendMinistryInvitation).toHaveBeenCalledTimes(1);
    expect(resendMinistryInvitation).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      'mi-1',
    );
    const listCalls = listInvitations.mock.calls.length;
    finish({ id: 'mi-1', deliveryStatus: 'pending' });

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.invitations_resend_queued_toast({ email: 'ana@example.com' }),
      ),
    );
    await waitFor(() =>
      expect(listInvitations.mock.calls.length).toBeGreaterThan(listCalls),
    );
    expect(listInvitations.mock.calls.at(-1)).toEqual(
      listInvitations.mock.calls[0],
    );
    expect(m.invitations_resend_queued_toast({ email: 'a' })).toContain(
      'na fila',
    );
  });

  it.each([
    [429, 'RESEND_COOLDOWN_ACTIVE', 'Aguarde um minuto antes de reenviar.'],
    [429, 'RESEND_DAILY_CAP_EXCEEDED', 'Limite de reenvios atingido por hoje.'],
    [
      409,
      'INVITATION_NOT_PENDING',
      'Este convite não está mais pendente. Atualize a lista.',
    ],
  ] as const)('explains a %i %s refusal in Portuguese and allows retry', async (status, code, text) => {
    const user = userEvent.setup();
    listInvitations.mockResolvedValue(page([row({ canResend: true })]));
    resendMinistryInvitation.mockRejectedValue(refusal(status, code));

    renderInvitations();
    await user.click(await resendItem('ana@example.com'));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith(text));
    expect(toastSuccess).not.toHaveBeenCalled();
    await openMenu('ana@example.com');
    expect(
      await screen.findByRole('menuitem', { name: m.invitations_resend() }),
    ).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Invitations revoke', () => {
  const revokeButton = async (email: string) => {
    await openMenu(email);
    return screen.findByRole('menuitem', { name: m.invitations_revoke() });
  };

  it('offers Revoke only on rows the server allows, Church rows included', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({
          id: 'mi-expired',
          email: 'expired@example.com',
          displayStatus: 'expired',
          canRevoke: true,
        }),
        row({ id: 'mi-leader', email: 'leader@example.com' }),
        row({
          kind: 'church',
          id: 'ci-admin',
          email: 'admin@example.com',
          ministryId: undefined,
          ministryName: undefined,
          ministryAccessLevel: undefined,
          churchAccessLevel: 'admin',
          canRevoke: true,
        }),
      ]),
    );

    renderInvitations();

    const [expired, leader, church] = await rows();
    const menuName = (email: string) => ({
      name: m.invitations_actions_label({ email }),
    });
    expect(
      within(expired).getByRole('button', menuName('expired@example.com')),
    ).toBeInTheDocument();
    expect(
      within(leader).queryByRole('button', menuName('leader@example.com')),
    ).not.toBeInTheDocument();
    expect(
      within(church).getByRole('button', menuName('admin@example.com')),
    ).toBeInTheDocument();
    await openMenu('admin@example.com');
    expect(
      await screen.findByRole('menuitem', { name: m.invitations_revoke() }),
    ).toBeInTheDocument();
  });

  it('warns that a Church offer takes its pending Ministry invitations with it and revokes it through the Church client', async () => {
    const user = userEvent.setup();
    listInvitations.mockResolvedValue(
      page([
        row({
          kind: 'church',
          id: 'ci-admin',
          email: 'admin@example.com',
          ministryId: undefined,
          ministryName: undefined,
          ministryAccessLevel: undefined,
          churchAccessLevel: 'admin',
          canRevoke: true,
        }),
      ]),
    );
    revokeChurchInvitation.mockResolvedValue(undefined);

    renderInvitations();
    await user.click(await revokeButton('admin@example.com'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Revogar o convite para admin@example.com?',
    );
    expect(dialog).toHaveTextContent(
      'Todos os convites de ministério pendentes desta oferta também são revogados.',
    );
    const listCalls = listInvitations.mock.calls.length;
    await user.click(
      within(dialog).getByRole('button', { name: 'Revogar convite' }),
    );

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        'Convite para admin@example.com revogado',
      ),
    );
    expect(revokeChurchInvitation).toHaveBeenCalledWith('ci-admin');
    expect(revokeMinistryInvitation).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(listInvitations.mock.calls.length).toBeGreaterThan(listCalls),
    );
  });

  it('changes nothing when the confirmation is canceled', async () => {
    const user = userEvent.setup();
    listInvitations.mockResolvedValue(page([row({ canRevoke: true })]));

    renderInvitations();
    await user.click(await revokeButton('ana@example.com'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Revogar o convite para ana@example.com?');
    expect(dialog).toHaveTextContent(m.invitations_revoke_description());
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(revokeMinistryInvitation).not.toHaveBeenCalled();
    expect(await rows()).toHaveLength(1);
  });

  it('revokes once on confirmation, blocks a second submit, reports success and refetches the current filters', async () => {
    const user = userEvent.setup();
    listInvitations.mockResolvedValue(page([row({ canRevoke: true })]));
    let finish: (value: unknown) => void = () => {};
    revokeMinistryInvitation.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    renderInvitations();
    await user.click(await revokeButton('ana@example.com'));
    const confirm = within(await screen.findByRole('alertdialog')).getByRole(
      'button',
      { name: 'Revogar convite' },
    );
    await user.click(confirm);

    await waitFor(() => expect(confirm).toBeDisabled());
    expect(confirm).toHaveTextContent('Revogando…');
    await user.click(confirm);
    expect(revokeMinistryInvitation).toHaveBeenCalledTimes(1);
    expect(revokeMinistryInvitation).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      'mi-1',
    );
    const listCalls = listInvitations.mock.calls.length;
    finish(undefined);

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        'Convite para ana@example.com revogado',
      ),
    );
    await waitFor(() =>
      expect(listInvitations.mock.calls.length).toBeGreaterThan(listCalls),
    );
    expect(listInvitations.mock.calls.at(-1)).toEqual(
      listInvitations.mock.calls[0],
    );
  });

  it.each([
    [
      409,
      'INVITATION_NOT_PENDING',
      'Este convite não está mais pendente. Atualize a lista.',
    ],
    [
      403,
      'INSUFFICIENT_INVITATION_AUTHORITY',
      'Não foi possível revogar o convite. Tente novamente.',
    ],
  ] as const)('explains a %i %s refusal in Portuguese and refetches', async (status, code, text) => {
    const user = userEvent.setup();
    listInvitations.mockResolvedValue(page([row({ canRevoke: true })]));
    revokeMinistryInvitation.mockRejectedValue(refusal(status, code));

    renderInvitations();
    await user.click(await revokeButton('ana@example.com'));
    const listCalls = listInvitations.mock.calls.length;
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Revogar convite',
      }),
    );

    await waitFor(() => expect(toastError).toHaveBeenCalledWith(text));
    expect(toastSuccess).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(listInvitations.mock.calls.length).toBeGreaterThan(listCalls),
    );
  });

  it('shows who revoked, when and why in Portuguese, archived Ministries included', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({
          id: 'manual',
          status: 'canceled',
          displayStatus: 'closed',
          closure: {
            actor: { id: 'u2', name: 'Bia' },
            at: '2026-11-02T10:00:00Z',
            reason: 'manual',
          },
        }),
        row({
          id: 'archived',
          ministryName: 'Coral antigo',
          status: 'canceled',
          displayStatus: 'closed',
          closure: {
            actor: { id: 'u3', name: 'Caio' },
            at: '2026-11-03T10:00:00Z',
            reason: 'ministry-archived',
          },
        }),
        row({
          kind: 'church',
          id: 'parent',
          email: 'parent@example.com',
          ministryId: undefined,
          ministryName: undefined,
          ministryAccessLevel: undefined,
          churchAccessLevel: 'admin',
          roles: [],
          status: 'canceled',
          displayStatus: 'closed',
          closure: {
            actor: { id: 'u3', name: 'Caio' },
            at: '2026-11-03T10:00:00Z',
            reason: 'ministry-archived',
          },
        }),
      ]),
    );

    renderInvitations();

    const [manual, archived, parent] = await rows();
    for (const card of [manual, archived, parent]) await expandCard(card);
    expect(manual).toHaveTextContent(
      'Revogado por Bia em 02/11/2026 10:00 · Revogado manualmente',
    );
    expect(archived).toHaveTextContent('Coral antigo');
    expect(archived).toHaveTextContent(
      'Revogado por Caio em 03/11/2026 10:00 · Revogado: Ministério arquivado',
    );
    expect(archived).not.toHaveTextContent('ministry-archived');
    expect(parent).toHaveTextContent(
      'Revogado por Caio em 03/11/2026 10:00 · Revogado: Ministério arquivado',
    );
  });

  it('shows an invitation revoked at rollout as replaced by direct add, with no actor', async () => {
    listInvitations.mockResolvedValue(
      page([
        row({
          id: 'rollout',
          status: 'canceled',
          displayStatus: 'closed',
          closure: {
            at: '2026-12-05T10:00:00Z',
            reason: 'replaced-by-direct-add',
          },
        }),
      ]),
    );

    renderInvitations();

    const [rollout] = await rows();
    await expandCard(rollout);
    expect(rollout).toHaveTextContent(
      'Revogado em 05/12/2026 10:00 · Revogado: substituído por adição direta',
    );
    expect(rollout).not.toHaveTextContent('replaced-by-direct-add');
  });
});

describe('Convites tab under Pessoas', () => {
  it('marks Convites active from the URL and badges it with the pending count', async () => {
    listInvitations.mockResolvedValue(
      page([row({})], {
        counts: { ...NO_COUNTS, pending: 5, expired: 2, closed: 9 },
      }),
    );

    renderInvitations();

    const nav = await screen.findByRole('navigation', {
      name: m.people_tabs_label(),
    });
    const members = within(nav).getByRole('link', {
      name: m.people_tab_members(),
    });
    expect(members).toHaveAttribute('href', '/app/people');
    expect(members).not.toHaveAttribute('aria-current');
    const invitations = await within(nav).findByRole('link', {
      name: `${m.people_tab_invitations()} ${m.people_tab_invitations_pending_other({ count: 5 })}`,
    });
    expect(invitations).toHaveAttribute('href', '/app/people/invitations');
    expect(invitations).toHaveAttribute('aria-current', 'page');
  });

  it('titles the intro Pessoas with Pendentes and Expirados chips and keeps Convidar pessoa in the body', async () => {
    listInvitations.mockResolvedValue(
      page([row({})], {
        counts: { ...NO_COUNTS, pending: 5, expired: 2, closed: 9 },
      }),
    );

    renderInvitations();

    const title = await screen.findByRole('heading', {
      level: 1,
      name: m.nav_people(),
    });
    const intro = title.closest('section') as HTMLElement;
    expect(within(intro).getByText(m.people_description())).toBeVisible();
    expect(
      await within(intro).findByTestId('invitations-pending-chip'),
    ).toHaveTextContent('5');
    expect(
      within(intro).getByTestId('invitations-expired-chip'),
    ).toHaveTextContent('2');
    expect(within(intro).queryByTestId('people-total-chip')).toBeNull();
    const invite = screen.getByRole('button', {
      name: m.invitations_invite_open(),
    });
    expect(invite).toHaveTextContent('Convidar pessoa');
    expect(intro).not.toContainElement(invite);
  });
});
