import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { XL_MEDIA_QUERY } from '@/hooks/use-media-query';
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

/** Opens the ⋯ menu of an invitation's mobile card. */
async function openMenu(email: string) {
  await userEvent.click(
    await within(await cardList()).findByRole('button', {
      name: m.invitations_actions_label({ email }),
    }),
  );
}

function desktopRow(email: string) {
  return screen
    .getAllByRole('row')
    .find((r) => r.textContent?.includes(email)) as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  overwriteGetLocale(() => 'pt-BR');
  signInAs(callerCapabilitiesFixture({ isChurchAdmin: true }));
});

describe('Invitations page', () => {
  it.each([
    { width: 'from 1280px', narrow: false },
    { width: 'below 1280px', narrow: true },
  ])('shows the date column only $width it has room', async ({ narrow }) => {
    const matchMedia = window.matchMedia.bind(window);
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...matchMedia(query),
      matches: !(narrow && query === XL_MEDIA_QUERY),
    }));

    listInvitations.mockResolvedValue(page([row({})]));

    renderInvitations();

    const table = await screen.findByRole('grid', {
      name: m.invitations_list_label(),
    });
    expect(
      within(table).queryAllByRole('columnheader', {
        name: m.invitations_column_end(),
      }),
    ).toHaveLength(narrow ? 0 : 1);
    spy.mockRestore();
  });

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

  it('shows no chip for a count of 0 (#2063)', async () => {
    listInvitations.mockResolvedValue(
      page([], { counts: { ...NO_COUNTS, expired: 3 } }),
    );
    renderInvitations();

    expect(
      await screen.findByTestId('invitations-expired-chip'),
    ).toHaveTextContent('3');
    expect(screen.queryByTestId('invitations-pending-chip')).toBeNull();
  });

  it('lists offers with their Ministry and access for an admin without a Volunteer profile', async () => {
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
    expect(first).toHaveTextContent('ana@example.com');
    expect(first).toHaveTextContent('Worship');
    expect(first).toHaveTextContent(m.ministry_invitation_access_volunteer());
    expect(second).toHaveTextContent('chief@example.com');
    expect(second).toHaveTextContent(m.join_church_access_admin());
    expect(listInvitations).toHaveBeenCalledWith({});
  });

  it('opens the invitation page from the eye on the phone card and keeps the actions in its ⋯ menu', async () => {
    listInvitations.mockResolvedValue(
      page([row({ canResend: true, roles: [] })]),
    );

    const { router } = renderInvitations();

    const [card] = await rows();
    expect(card).not.toHaveTextContent('Pastor Paulo');
    expect(
      within(card).queryByRole('button', { name: /detalhes/i }),
    ).toBeNull();
    // Actions live in the menu, not as buttons in the card body.
    expect(
      within(card).queryByRole('button', { name: m.invitations_resend() }),
    ).not.toBeInTheDocument();
    const menu = within(card).getByRole('button', {
      name: m.invitations_actions_label({ email: 'ana@example.com' }),
    });
    // The email is plain text: the eye is the one way in, followed by the ⋯ menu.
    expect(within(card).getAllByRole('link')).toHaveLength(1);
    const view = within(card).getByRole('link', {
      name: m.invitations_view_label({ email: 'ana@example.com' }),
    });
    expect(view).toHaveTextContent('');
    expect([
      ...(view.closest('[data-slot="row-actions"]') as HTMLElement).children,
    ]).toEqual([view, menu]);
    await userEvent.click(view);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/app/people/invitations/ministry/mi-1',
      ),
    );
  });
  it('names an addressee who deleted their account as Conta excluída, on the card, the row and its actions', async () => {
    listInvitations.mockResolvedValue(
      page([row({ email: '', status: 'canceled', displayStatus: 'closed' })]),
    );
    const deleted = m.person_deleted_account();

    renderInvitations();

    const [card] = await rows();
    expect(within(card as HTMLElement).getByText(deleted)).toHaveClass(
      'text-muted-foreground',
    );
    expect(
      within(card as HTMLElement).getByRole('link', {
        name: m.invitations_view_label({ email: deleted }),
      }),
    ).toBeInTheDocument();
    const main = desktopRow(deleted);
    expect(within(main).getByText(deleted)).toHaveClass(
      'text-muted-foreground',
    );
    expect(
      within(main).getByRole('link', {
        name: m.invitations_view_label({ email: deleted }),
      }),
    ).toBeInTheDocument();
  });

  it('shows one line per invitation on desktop, ending with the eye and the ⋯ menu', async () => {
    listInvitations.mockResolvedValue(
      page([row({ canResend: true, canRevoke: true })]),
    );

    renderInvitations();

    await rows();
    expect(
      screen.getAllByRole('columnheader').map((header) => header.textContent),
    ).toEqual(['Convite', 'Convidado para', 'Situação', 'Data', 'Ações']);
    for (const gone of ['Convidado por', 'Criado em', 'Detalhes']) {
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
    expect(within(main).getAllByRole('link')).toHaveLength(1);
    const view = within(main).getByRole('link', {
      name: m.invitations_view_label({ email: 'ana@example.com' }),
    });
    expect(view).toHaveAttribute(
      'href',
      '/app/people/invitations/ministry/mi-1',
    );
    expect(within(main).getAllByRole('button')).toHaveLength(1);
    const actions = cells.at(-1) as HTMLElement;
    expect([
      ...(actions.querySelector('[data-slot="row-actions"]') as HTMLElement)
        .children,
    ]).toEqual([
      view,
      within(main).getByRole('button', {
        name: m.invitations_actions_label({ email: 'ana@example.com' }),
      }),
    ]);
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
      'Expirou em 30/10/2026 09:00',
    ]);
    expect(cellsOf('open@example.com')).toEqual([
      'Worship · Líder do ministério',
      'Pendente',
      'Expira em 20/11/2026 13:00',
    ]);
    expect(cellsOf('gone@example.com')).toEqual([
      'Administrador',
      'Revogado',
      'Revogado em 15/10/2026 18:30',
    ]);
    // A close time that was never recorded shows no date, never the expiry.
    expect(cellsOf('old@example.com')).toEqual([
      'Worship · Voluntário',
      'Recusado',
      '',
    ]);
  });

  it.each([
    ['pt-BR', 'accepted', 'Aceito', 'Aceito em 15/10/2026 18:30'],
    ['pt-BR', 'rejected', 'Recusado', 'Recusado em 15/10/2026 18:30'],
    ['pt-BR', 'canceled', 'Revogado', 'Revogado em 15/10/2026 18:30'],
    ['en', 'rejected', 'Declined', /^Declined on /],
  ] as const)('says in %s how a closed invitation ended: %s', async (locale, status, word, date) => {
    overwriteGetLocale(() => locale);
    listInvitations.mockResolvedValue(
      page([
        row({
          status,
          displayStatus: 'closed',
          closure: { at: '2026-10-15T18:30:00Z' },
        }),
      ]),
    );
    renderInvitations();

    const [closed] = await rows();
    for (const place of [
      closed as HTMLElement,
      desktopRow('ana@example.com'),
    ]) {
      expect(within(place).getByText(word)).toBeInTheDocument();
      expect(within(place).getByText(date)).toBeInTheDocument();
    }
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

  it('badges an expired offer', async () => {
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
    expect(expired).toHaveTextContent(m.invitations_expired_badge());
    expect(queued).not.toHaveTextContent(m.invitations_expired_badge());
  });

  it('shows a leader-level row read-only', async () => {
    signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));
    listInvitations.mockResolvedValue(
      page([row({ ministryAccessLevel: 'leader', roles: [] })], {
        options: LEADER_OPTIONS,
      }),
    );

    renderInvitations();

    const [only] = await rows();
    expect(only).toHaveTextContent('Worship · Líder do ministério');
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

  it('drops a Ministry the server does not know and loads unfiltered', async () => {
    listInvitations.mockImplementation(
      async (params: { ministryId?: string }) => {
        if (params.ministryId) throw refusal(404, 'NOT_FOUND');
        return page([]);
      },
    );
    const { router } = renderInvitations(
      '/app/people/invitations?ministryId=11111111-1111-4111-8111-111111111111',
    );

    expect(await screen.findByText(m.invitations_empty())).toBeVisible();
    expect(listInvitations).toHaveBeenLastCalledWith({});
    expect(router.state.location.search).toEqual({});
    expect(screen.queryByText(m.invitations_load_failed())).toBeNull();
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

  it.each([
    ['empty', false],
    ['listing', true],
  ])('keeps Convidar pessoa on the filters toolbar, as on Membros, when %s', async (_state, listing) => {
    listInvitations.mockResolvedValue(page(listing ? [row({})] : []));
    renderInvitations();
    const invite = await screen.findByRole('button', {
      name: m.invitations_invite_open(),
    });
    expect(invite.closest('[data-slot="filter-toolbar"]')).toContainElement(
      screen.getByRole('form', { name: m.invitations_filters_label() }),
    );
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

  it('opens every filter below its trigger, Situação included', async () => {
    listInvitations.mockResolvedValue(page([row({})]));
    const user = userEvent.setup();

    renderInvitations();
    await rows();
    for (const label of [
      m.invitations_filter_status(),
      m.invitations_filter_ministry(),
      m.invitations_filter_invited_as(),
    ]) {
      await user.click(screen.getByRole('combobox', { name: label }));
      const listbox = await screen.findByRole('listbox');
      // jsdom never aligns the chosen item over the trigger (a browser does, on a mouse open), so the popup's own
      // flag is the observable: false means it opens below the trigger in every browser.
      const popup = listbox.closest('[data-side]') as HTMLElement;
      expect(popup).toHaveAttribute('data-side', 'bottom');
      expect(popup).not.toHaveAttribute('data-align-trigger', 'true');
      await user.keyboard('{Escape}');
      await waitFor(() =>
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
      );
    }
  });

  it('searches the Ministry filter among the loaded Ministries, Todos os ministérios set apart', async () => {
    listInvitations.mockResolvedValue(page([row({})]));
    const user = userEvent.setup();

    const { router } = renderInvitations();
    await rows();
    const ministry = screen.getByRole('combobox', {
      name: m.invitations_filter_ministry(),
    });
    expect(ministry).toHaveTextContent('Todos os ministérios');
    await user.click(ministry);
    const listbox = await screen.findByRole('listbox');
    const texts = (scope: HTMLElement) =>
      within(scope)
        .getAllByRole('option')
        .map((option) => option.textContent);
    const [broad, ministries] = within(listbox).getAllByRole('group');
    expect(texts(broad)).toEqual(['Todos os ministérios']);
    expect(texts(ministries)).toEqual(['Kids', 'Worship']);
    expect(within(listbox).getAllByRole('separator')).toHaveLength(1);

    await user.type(
      screen.getByRole('combobox', { name: m.ministry_select_search() }),
      'WOR',
    );
    // The broad choice stays listed whatever is typed; the search filters only the Ministries.
    await waitFor(() =>
      expect(texts(listbox)).toEqual(['Todos os ministérios', 'Worship']),
    );
    await user.click(screen.getByRole('option', { name: 'Worship' }));

    await vi.waitFor(() =>
      expect(listInvitations).toHaveBeenLastCalledWith({
        ministryId: '11111111-1111-4111-8111-111111111111',
      }),
    );
    expect(router.state.location.search).toEqual({
      ministryId: '11111111-1111-4111-8111-111111111111',
    });
    expect(listInvitations).toHaveBeenCalledTimes(2);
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
      'A pessoa não poderá mais aceitar este convite, nem os de ministério que vieram junto, e não será avisada.',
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

  it('puts the filters and Convidar pessoa on one toolbar, the action after the filters', async () => {
    listInvitations.mockResolvedValue(page([]));

    renderInvitations();
    expect(await screen.findByText(m.invitations_empty())).toBeVisible();

    const filters = screen.getByRole('form', {
      name: m.invitations_filters_label(),
    });
    const invite = screen.getByRole('button', {
      name: m.invitations_invite_open(),
    });
    const toolbar = filters.closest('[data-slot="filter-toolbar"]');
    expect(toolbar).toContainElement(invite);
    expect(filters).not.toContainElement(invite);
    expect(
      filters.compareDocumentPosition(invite) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The empty line reads below the toolbar, never between the filters and the action.
    expect(toolbar).not.toContainElement(
      screen.getByText(m.invitations_empty()),
    );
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
