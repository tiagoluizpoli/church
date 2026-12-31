import { m } from '@church/i18n/messages';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type {
  GetNotifications200,
  GetNotifications200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';
import {
  callerCapabilitiesApiMock,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { pickCalendarDate } from '@/tests/setup/date-picker';
import { renderRoute } from '@/tests/setup/render-route';
import { notificationsApi } from '@/utils/api-instances';

// The fixtures are dated: pin now() before them, whatever day the suite runs.
beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-12-26T12:00:00.000Z' }),
  });
});

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
    signOut: vi.fn(),
    useSession: () => ({ data: { user: { name: 'Ana' } } }),
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  callerCapabilitiesApi: (await import('@/tests/setup/caller-capabilities'))
    .callerCapabilitiesApiMock,
  notificationsApi: {
    getNotifications: vi.fn(),
    getNotificationMinistryOptions: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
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

const getNotifications = vi.mocked(notificationsApi.getNotifications);
const getNotificationMinistryOptions = vi.mocked(
  notificationsApi.getNotificationMinistryOptions,
);
const markNotificationRead = vi.mocked(notificationsApi.markNotificationRead);
const markAllNotificationsRead = vi.mocked(
  notificationsApi.markAllNotificationsRead,
);

const ID = '22222222-2222-4222-8222-222222222222';
const INVITATION_ID = '33333333-3333-4333-8333-333333333333';
const CHECK_ID = '44444444-4444-4444-8444-444444444444';
const TIME_ZONE = 'America/Sao_Paulo';
// 13:10Z on Thursday 3 Dec is 10:10 in São Paulo: "Ontem" is the 2nd, the 1st is a Tuesday.
const NOW = '2026-12-03T13:10:00.000Z';

const shift = {
  eventTitle: 'Culto',
  startsAt: '2026-12-06T12:00:00.000Z',
  endsAt: '2026-12-06T13:00:00.000Z',
  roleName: 'Voz',
  sectorName: 'Coro',
};

/** Unread, today 09:42: one labelled line per change. */
const updated: GetNotifications200ItemsItem = {
  id: 'updated',
  kind: 'schedule_updated',
  category: 'schedules',
  needsAction: false,
  data: {
    cycleId: ID,
    cycleName: 'Dezembro',
    ministryId: ID,
    ministryName: 'Louvor',
    churchTimezone: TIME_ZONE,
    changes: [{ kind: 'added', assignment: shift }],
  },
  createdAt: '2026-12-03T12:42:00.000Z',
};

/** Unread, yesterday: opens the invitation page. */
const invitation: GetNotifications200ItemsItem = {
  id: 'invitation',
  kind: 'ministry_invitation',
  category: 'ministries',
  needsAction: true,
  data: {
    ministryInvitationId: INVITATION_ID,
    ministryId: ID,
    ministryName: 'Recepção',
    churchName: 'Igreja Graça',
    churchLogoUrl: null,
    churchAccent: null,
    churchTimezone: 'America/Sao_Paulo',
    inviterName: 'Ana Souza',
    ministryAccessLevel: 'volunteer',
    roleNames: ['Voz'],
    expiresAt: '2026-12-20T13:00:00.000Z',
  },
  createdAt: '2026-12-02T15:00:00.000Z',
};

/** Read, Tuesday the 1st: nothing more to show, so no chevron. */
const added: GetNotifications200ItemsItem = {
  id: 'added',
  kind: 'ministry_added',
  category: 'ministries',
  needsAction: false,
  data: {
    membershipId: ID,
    ministryId: ID,
    ministryName: 'Mídia',
    actorName: 'Ada Lima',
    ministryAccessLevel: 'volunteer',
    roleNames: ['Câmera'],
  },
  createdAt: '2026-12-01T18:00:00.000Z',
  readAt: '2026-12-01T19:00:00.000Z',
};

/** Unread, Tuesday the 1st: its open check is a line of its own that opens the check. */
const addedWithCheck: GetNotifications200ItemsItem = {
  id: 'added-check',
  kind: 'ministry_added',
  category: 'ministries',
  needsAction: false,
  data: {
    membershipId: ID,
    ministryId: ID,
    ministryName: 'Louvor',
    actorName: 'Ada Lima',
    ministryAccessLevel: 'volunteer',
    roleNames: ['Voz'],
    openChecks: [{ cycleId: ID, cycleName: 'Janeiro', checkId: CHECK_ID }],
  },
  createdAt: '2026-12-01T12:00:00.000Z',
};

/** Unread, today: the Trial-ending notice, with the price it becomes. */
const trialEnding: GetNotifications200ItemsItem = {
  id: 'trial-ending',
  kind: 'trial_ending',
  category: 'billing',
  needsAction: false,
  data: {
    module: 'scheduling',
    lastDay: '2026-12-09',
    daysBefore: 7,
    priceReais: 50,
  },
  createdAt: '2026-12-03T11:00:00.000Z',
};

/** A money event of April's Bill (spec #1551 section 9). */
const moneyEvent = (
  kind:
    | 'bill_issued'
    | 'payment_confirmed'
    | 'payment_attempt_failed'
    | 'bill_overdue'
    | 'bill_reopened'
    | 'debt_still_owed'
    | 'bill_waived',
  data: Record<string, unknown>,
  id: string = kind,
): GetNotifications200ItemsItem =>
  ({
    id,
    kind,
    category: 'billing',
    needsAction: true,
    data: {
      billId: 'b1791000-0000-4000-8000-000000000001',
      amountCentavos: 9900,
      ...data,
    },
    createdAt: '2026-12-03T11:00:00.000Z',
  }) as GetNotifications200ItemsItem;

/** The turn-off bell, as each audience reads it: an Admin's carries no amount. */
const turnedOff = (
  audience: 'billing' | 'manager',
): GetNotifications200ItemsItem => ({
  id: `turned-off-${audience}`,
  kind: 'module_turned_off',
  category: 'billing',
  needsAction: false,
  data: {
    module: 'scheduling',
    appliedAt: '2026-12-01T03:00:00.000Z',
    churchTimezone: TIME_ZONE,
    ...(audience === 'billing' ? { audience, priceReais: 50 } : { audience }),
  },
  createdAt: '2026-12-01T03:00:00.000Z',
});

/** Spec #1550's Range, price and Terms notices, as the Owner reads them. */
const rangeApproaching: GetNotifications200ItemsItem = {
  id: 'range-approaching',
  kind: 'member_range_approaching',
  category: 'billing',
  needsAction: false,
  data: {
    memberCount: 135,
    nextRange: { from: 151, upTo: 500 },
    modules: [{ module: 'scheduling', priceReais: 99 }],
  },
  createdAt: '2026-12-03T10:00:00.000Z',
};

const rangeCrossed: GetNotifications200ItemsItem = {
  id: 'range-crossed',
  kind: 'member_range_crossed',
  category: 'billing',
  needsAction: false,
  data: {
    memberCount: 151,
    memberRange: { from: 151, upTo: 500 },
    previousRange: { from: 0, upTo: 150 },
    modules: [{ module: 'scheduling', priceReais: 99, previousPriceReais: 50 }],
  },
  createdAt: '2026-12-03T09:00:00.000Z',
};

const priceChange: GetNotifications200ItemsItem = {
  id: 'price-change',
  kind: 'price_change',
  category: 'billing',
  needsAction: false,
  data: {
    module: 'scheduling',
    memberRange: { from: 0, upTo: 150 },
    priceReais: 59,
    previousPriceReais: 50,
    firstBillOn: '2027-02-01',
  },
  createdAt: '2026-12-03T08:00:00.000Z',
};

const termsAnnounced: GetNotifications200ItemsItem = {
  id: 'terms-announced',
  kind: 'terms_version',
  category: 'billing',
  needsAction: false,
  data: {
    version: '2',
    effectiveFrom: '2027-01-20T03:00:00.000Z',
    churchTimezone: TIME_ZONE,
    moment: 'announced',
  },
  createdAt: '2026-12-03T07:00:00.000Z',
};

/** Spec #1555's retention warnings, the second with an overdue Bill. */
const dataDeletionSoon: GetNotifications200ItemsItem = {
  id: 'data-deletion-soon',
  kind: 'module_data_deletion_soon',
  category: 'billing',
  needsAction: false,
  data: {
    module: 'scheduling',
    offSince: '2027-03-01T03:00:00.000Z',
    queuedAt: '2028-01-31T03:00:00.000Z',
    deletionOn: '2028-03-02',
    hasOverdueBill: false,
  },
  createdAt: '2028-01-31T03:00:00.000Z',
};

const dataDeletionWeek: GetNotifications200ItemsItem = {
  id: 'data-deletion-week',
  kind: 'module_data_deletion_week',
  category: 'billing',
  needsAction: false,
  data: {
    module: 'scheduling',
    offSince: '2027-03-01T03:00:00.000Z',
    queuedAt: '2028-02-24T03:00:00.000Z',
    deletionOn: '2028-03-02',
    hasOverdueBill: true,
  },
  createdAt: '2028-02-24T03:00:00.000Z',
};

const pixAutomaticUnavailable: GetNotifications200ItemsItem = {
  id: 'pix-automatic-unavailable',
  kind: 'pix_automatic_unavailable',
  category: 'billing',
  needsAction: false,
  data: { dueOn: '2027-05-10' },
  createdAt: '2027-05-06T12:00:00.000Z',
};

const paymentMethodStopped: GetNotifications200ItemsItem = {
  id: 'payment-method-stopped',
  kind: 'payment_method_stopped',
  category: 'billing',
  needsAction: false,
  data: { method: 'pix-automatic', reason: 'expired' },
  createdAt: '2027-05-05T12:00:00.000Z',
};

const paymentMethodOnFile: GetNotifications200ItemsItem = {
  id: 'payment-method-on-file',
  kind: 'payment_method_on_file',
  category: 'billing',
  needsAction: false,
  data: { method: 'pix-automatic' },
  createdAt: '2027-05-04T12:00:00.000Z',
};

const page = (
  items: GetNotifications200ItemsItem[],
  extra: Partial<GetNotifications200> = {},
): GetNotifications200 => ({
  items,
  unreadCount: items.filter(({ readAt }) => readAt == null).length,
  ...extra,
});

const LOUVOR_ID = '55555555-5555-4555-8555-555555555555';

function renderPage(search = '') {
  return renderRoute({
    initialPath: `/app/notifications${search}`,
    churchTimezone: TIME_ZONE,
  });
}

const table = () =>
  screen.findByRole('grid', { name: m.notification_inbox_title() });
const mobileList = () => screen.findByTestId('notifications-mobile-list');

async function desktopRow(title: string) {
  const row = within(await table())
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryByText(title));
  if (!row) throw new Error(`no row for ${title}`);
  return row;
}

/** Opens a desktop row's ⋯ menu and picks "Marcar como lida". */
async function markReadFromMenu(row: HTMLElement, title: string) {
  await userEvent.click(
    within(row).getByRole('button', {
      name: m.row_actions_menu_label({ name: title }),
    }),
  );
  await userEvent.click(
    await screen.findByRole('menuitem', { name: m.notification_mark_read() }),
  );
}

describe('Notifications page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setTestClock({ instant: parseInstant({ value: NOW }) });
    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ hasVolunteerMembership: true }),
    );
    markNotificationRead.mockResolvedValue({ marked: true });
    markAllNotificationsRead.mockResolvedValue({ marked: true });
    getNotificationMinistryOptions.mockResolvedValue({
      items: [{ id: LOUVOR_ID, name: 'Louvor' }],
    });
    window.localStorage.clear();
  });

  it('opens on the intro panel, then groups the server-ordered rows under day rows', async () => {
    getNotifications.mockResolvedValue(page([updated, invitation, added]));
    renderPage();

    expect(
      await screen.findByRole('heading', {
        name: m.notification_inbox_title(),
      }),
    ).toBeVisible();
    expect(screen.getByText(m.notification_inbox_description())).toBeVisible();
    const rows = within(await table())
      .getAllByRole('row')
      .slice(1);
    expect(rows.map((row) => row.textContent?.split(/\d{2}:\d{2}/)[0])).toEqual(
      [
        'Hoje',
        expect.stringContaining('Escala de Louvor atualizada'),
        'Ontem',
        expect.stringContaining('Você foi convidado para servir em Recepção'),
        'Terça, 1 de dez.',
        expect.stringContaining('Você agora faz parte de Mídia'),
      ],
    );
    expect(within(rows[1] as HTMLElement).getByText('09:42')).toBeVisible();
    expect(getNotifications).toHaveBeenCalledWith();
  });

  it('keeps the eyes in one line: a read row holds the menu place at the button size', async () => {
    getNotifications.mockResolvedValue(page([{ ...invitation, readAt: NOW }]));
    renderPage();

    const title = 'Você foi convidado para servir em Recepção';
    const eye = within(await desktopRow(title)).getByRole('button', {
      name: m.row_actions_view_label({ name: title }),
    });

    // jsdom lays nothing out: the icon button is `size-8`, so the empty place is too.
    expect(eye.nextElementSibling).toHaveClass('size-8', 'max-md:size-11');
  });

  it('marks a row read and goes to its target with the eye', async () => {
    getNotifications.mockResolvedValue(page([updated, invitation]));
    const { router } = renderPage();

    const row = await desktopRow('Você foi convidado para servir em Recepção');
    await userEvent.click(
      within(row).getByRole('button', {
        name: m.row_actions_view_label({
          name: 'Você foi convidado para servir em Recepção',
        }),
      }),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('invitation');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/app/invitations/ministry/${INVITATION_ID}`,
      ),
    );
  });

  it('marks a row read and goes to its target when the row itself is tapped', async () => {
    getNotifications.mockResolvedValue(page([updated, invitation]));
    const { router } = renderPage();

    const row = await desktopRow('Você foi convidado para servir em Recepção');
    await userEvent.click(
      within(row).getByText('Você foi convidado para servir em Recepção'),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('invitation');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/app/invitations/ministry/${INVITATION_ID}`,
      ),
    );
  });

  describe.each([
    ['the trial-ending notice', trialEnding, 'O teste grátis'],
    ['the data-deletion notice', dataDeletionSoon, 'serão apagados'],
    ['the last data-deletion notice', dataDeletionWeek, 'serão apagados'],
  ] as const)('%s', (_name, notice, words) => {
    // The Owner holds the Admin's permissions and the bills; Finance only the bills.
    it.each([
      ['the Owner', { isChurchAdmin: true, seesBills: true }],
      ['an Admin', { isChurchAdmin: true }],
    ] as const)('opens Módulos for %s', async (_who, persona) => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture(persona),
      );
      getNotifications.mockResolvedValue(page([notice]));
      const { router } = renderPage();

      await userEvent.click(
        await within(await table()).findByRole('button', {
          name: /^Ver (?!detalhes)/,
        }),
      );

      expect(markNotificationRead).toHaveBeenCalledWith(notice.id);
      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/app/modules'),
      );
    });

    it('opens nothing for Finance, who has no Módulos page', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ seesBills: true }),
      );
      getNotifications.mockResolvedValue(page([notice]));
      const { router } = renderPage();

      const list = within(await table());
      await userEvent.click(await list.findByText(new RegExp(words)));

      expect(
        list.queryByRole('button', { name: /^Ver (?!detalhes)/ }),
      ).toBeNull();
      expect(router.state.location.pathname).toBe('/app/notifications');
    });
  });

  it('goes to the target when a phone card itself is tapped', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    const { router } = renderPage();

    const list = await mobileList();
    await userEvent.click(
      within(list).getByText('Você foi convidado para servir em Recepção'),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('invitation');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/app/invitations/ministry/${INVITATION_ID}`,
      ),
    );
  });

  it('keeps an old Scheduling notice while the Module is off, and opens the off screen from it', async () => {
    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({
        hasVolunteerMembership: true,
        schedulingOff: true,
      }),
    );
    getNotifications.mockResolvedValue(page([updated]));
    const { router } = renderPage();

    await userEvent.click(
      within(await desktopRow('Escala de Louvor atualizada')).getByRole(
        'button',
        {
          name: m.row_actions_view_label({
            name: 'Escala de Louvor atualizada',
          }),
        },
      ),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('updated');
    expect(
      await screen.findByRole('heading', { name: m.scheduling_off_title() }),
    ).toHaveFocus();
    expect(router.state.location.pathname).toBe('/app/my-schedule');
  });

  it('expands the labelled lines in place and marks the row read', async () => {
    getNotifications.mockResolvedValue(page([updated, added]));
    renderPage();

    expect(
      within(await desktopRow('Você agora faz parte de Mídia')).queryByRole(
        'button',
        { name: m.notification_details_expand() },
      ),
    ).not.toBeInTheDocument();
    const row = await desktopRow('Escala de Louvor atualizada');
    await userEvent.click(
      within(row).getByRole('button', {
        name: m.notification_details_expand(),
      }),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('updated');
    const detail = await desktopRow(m.notification_detail_added());
    expect(detail).toHaveTextContent(
      'dom 6 dez · 09:00–10:00 · Culto · Voz · Coro',
    );
    const collapse = within(
      await desktopRow('Escala de Louvor atualizada'),
    ).getByRole('button', { name: m.notification_details_collapse() });
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(collapse);
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('grid', { name: m.notification_inbox_title() }),
        ).queryByText(m.notification_detail_added()),
      ).not.toBeInTheDocument(),
    );
  });

  it('lists the "added" open check as a line that opens the check', async () => {
    getNotifications.mockResolvedValue(page([addedWithCheck]));
    renderPage();

    await userEvent.click(
      within(await desktopRow('Você agora faz parte de Louvor')).getByRole(
        'button',
        { name: m.notification_details_expand() },
      ),
    );

    expect(
      within(await table()).getByRole('link', {
        name: m.notification_ministry_added_open_check({
          cycleName: 'Janeiro',
        }),
      }),
    ).toHaveAttribute('href', `/app/availability/${CHECK_ID}`);
  });

  it('marks one row read with "Marcar como lida"', async () => {
    getNotifications.mockResolvedValue(page([updated, added]));
    renderPage();

    // A read row has nothing for the menu: the eye alone.
    expect(
      within(await desktopRow('Você agora faz parte de Mídia')).queryByRole(
        'button',
        {
          name: m.row_actions_menu_label({
            name: 'Você agora faz parte de Mídia',
          }),
        },
      ),
    ).not.toBeInTheDocument();
    await markReadFromMenu(
      await desktopRow('Escala de Louvor atualizada'),
      'Escala de Louvor atualizada',
    );

    expect(markNotificationRead).toHaveBeenCalledWith('updated');
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('grid', { name: m.notification_inbox_title() }),
        ).queryByRole('button', {
          name: m.row_actions_menu_label({
            name: 'Escala de Louvor atualizada',
          }),
        }),
      ).not.toBeInTheDocument(),
    );
  });

  it('marks everything read, then says "Tudo lido" with the button disabled', async () => {
    getNotifications.mockResolvedValue(page([updated, invitation, added]));
    renderPage();

    expect(await screen.findByText('2 não lidas')).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: m.notification_mark_all_read() }),
    );

    expect(markAllNotificationsRead).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(m.notification_bell_all_read()),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: m.notification_mark_all_read() }),
    ).toBeDisabled();
  });

  it('says so when "Carregar mais" fails, and lets it be tried again', async () => {
    const toastError = vi.spyOn(toast, 'error');
    getNotifications
      .mockResolvedValueOnce(page([updated], { nextCursor: 'older' }))
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(page([added]));
    renderPage();

    await desktopRow('Escala de Louvor atualizada');
    await userEvent.click(
      screen.getByRole('button', { name: m.notification_load_more() }),
    );

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(m.notification_load_more_error()),
    );
    await userEvent.click(
      screen.getByRole('button', { name: m.notification_load_more() }),
    );
    expect(await desktopRow('Você agora faz parte de Mídia')).toBeVisible();
  });

  it('loads older rows with the cursor on "Carregar mais"', async () => {
    getNotifications
      .mockResolvedValueOnce(page([updated], { nextCursor: 'older' }))
      .mockResolvedValueOnce(page([added]));
    renderPage();

    await desktopRow('Escala de Louvor atualizada');
    await userEvent.click(
      screen.getByRole('button', { name: m.notification_load_more() }),
    );

    expect(getNotifications).toHaveBeenLastCalledWith({ cursor: 'older' });
    expect(await desktopRow('Você agora faz parte de Mídia')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.notification_load_more() }),
    ).not.toBeInTheDocument();
  });

  it('offers a retry when the inbox fails to load', async () => {
    getNotifications
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(page([updated]));
    renderPage();

    // A non-HTTP failure is never retried by the app's query client.
    await userEvent.click(
      await screen.findByRole('button', { name: m.notification_retry() }),
    );

    expect(await desktopRow('Escala de Louvor atualizada')).toBeVisible();
  });

  it('shows each row as a phone card with its expanded detail and footer buttons', async () => {
    getNotifications.mockResolvedValue(page([updated, added]));
    renderPage();

    const list = await mobileList();
    expect(within(list).getByText('Hoje')).toBeVisible();
    const [card] = within(list)
      .getAllByRole('listitem')
      .filter((item) =>
        within(item).queryByText('Escala de Louvor atualizada'),
      );
    if (!card) throw new Error('no card');
    const footer = within(card).getByRole('group', {
      name: m.notification_column_actions(),
    });
    await userEvent.click(
      within(footer).getByRole('button', {
        name: m.notification_details_expand(),
      }),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('updated');
    expect(
      await within(card).findByText(m.notification_detail_added()),
    ).toBeVisible();
    expect(
      within(footer).getByRole('button', {
        name: m.notification_details_collapse(),
      }),
    ).toBeVisible();
    const readCard = within(list)
      .getAllByRole('listitem')
      .find((item) =>
        within(item).queryByText('Você agora faz parte de Mídia'),
      );
    // A read card keeps its eye, without the ⋯ menu.
    const readFooter = within(readCard as HTMLElement).getByRole('group', {
      name: m.notification_column_actions(),
    });
    expect(
      within(readFooter).getByRole('button', {
        name: m.row_actions_view_label({
          name: 'Você agora faz parte de Mídia',
        }),
      }),
    ).toBeVisible();
    expect(
      within(readFooter).queryByRole('button', {
        name: m.row_actions_menu_label({
          name: 'Você agora faz parte de Mídia',
        }),
      }),
    ).not.toBeInTheDocument();
  });

  it('keeps keyboard focus on the chevron when it expands a row', async () => {
    getNotifications.mockResolvedValue(page([updated]));
    renderPage();

    const chevron = within(
      await desktopRow('Escala de Louvor atualizada'),
    ).getByRole('button', { name: m.notification_details_expand() });
    await userEvent.click(chevron);

    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName(
        m.notification_details_collapse(),
      ),
    );
    expect(markNotificationRead).toHaveBeenCalledWith('updated');
  });

  it('moves focus to the row\'s eye once its ⋯ menu goes with "Marcar como lida"', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    renderPage();

    await markReadFromMenu(
      await desktopRow('Você foi convidado para servir em Recepção'),
      'Você foi convidado para servir em Recepção',
    );

    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName(
        m.row_actions_view_label({
          name: 'Você foi convidado para servir em Recepção',
        }),
      ),
    );
  });

  it('separates the title, summary and tag in what the row says', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    renderPage();

    const row = await desktopRow('Você foi convidado para servir em Recepção');
    expect(within(row).getByRole('rowheader')).toHaveAccessibleName(
      `${m.notification_unread_badge()}: Você foi convidado para servir em Recepção. ${m.email_invitation_serve_body_inviter({ inviterName: 'Ana Souza', ministryName: 'Recepção', churchName: 'Igreja Graça' })} ${m.notification_action_accept()}`,
    );
  });

  describe('filters', () => {
    it('reads the filters from the address into the request', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      renderPage(
        `?unread=true&category=schedules&ministryId=${LOUVOR_ID}&from=2026-12-01&to=2026-12-03`,
      );

      await desktopRow('Escala de Louvor atualizada');
      expect(getNotifications).toHaveBeenCalledWith({
        unread: 'true',
        category: 'schedules',
        ministryId: LOUVOR_ID,
        from: '2026-12-01',
        to: '2026-12-03',
      });
      expect(
        screen.getByRole('switch', { name: m.notification_filter_unread() }),
      ).toBeChecked();
    });

    it('drops malformed values in the address instead of failing', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      renderPage('?unread=maybe&category=news&ministryId=nope&from=2026-13-40');

      await desktopRow('Escala de Louvor atualizada');
      expect(getNotifications).toHaveBeenCalledWith();
    });

    it('filters by Igreja, from the list and from the address', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      const { router } = renderPage();

      await desktopRow('Escala de Louvor atualizada');
      await userEvent.click(
        screen.getByRole('combobox', {
          name: m.notification_filter_category(),
        }),
      );
      await userEvent.click(
        await screen.findByRole('option', { name: 'Igreja' }),
      );
      await waitFor(() =>
        expect(getNotifications).toHaveBeenLastCalledWith({
          category: 'church',
        }),
      );
      expect(router.state.location.search).toEqual({ category: 'church' });
    });

    it('puts a chosen filter in the address and in the request', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      const { router } = renderPage();

      await desktopRow('Escala de Louvor atualizada');
      await userEvent.click(
        screen.getByRole('combobox', {
          name: m.notification_filter_category(),
        }),
      );
      await userEvent.click(
        await screen.findByRole('option', {
          name: m.notification_category_swaps(),
        }),
      );
      await waitFor(() =>
        expect(getNotifications).toHaveBeenLastCalledWith({
          category: 'swaps',
        }),
      );
      expect(router.state.location.search).toEqual({ category: 'swaps' });

      await userEvent.click(
        screen.getByRole('combobox', {
          name: m.notification_filter_ministry(),
        }),
      );
      await userEvent.click(
        await screen.findByRole('option', { name: 'Louvor' }),
      );
      await waitFor(() =>
        expect(getNotifications).toHaveBeenLastCalledWith({
          category: 'swaps',
          ministryId: LOUVOR_ID,
        }),
      );

      await userEvent.click(
        screen.getByRole('switch', { name: m.notification_filter_unread() }),
      );
      await waitFor(() =>
        expect(getNotifications).toHaveBeenLastCalledWith({
          category: 'swaps',
          ministryId: LOUVOR_ID,
          unread: 'true',
        }),
      );
      expect(router.state.location.search).toEqual({
        category: 'swaps',
        ministryId: LOUVOR_ID,
        unread: true,
      });

      await userEvent.click(
        screen.getByRole('button', {
          name: m.notification_filters_clear_all(),
        }),
      );
      await waitFor(() => expect(router.state.location.search).toEqual({}));
      expect(
        screen.queryByRole('button', {
          name: m.notification_filters_clear_all(),
        }),
      ).not.toBeInTheDocument();
    });

    it('offers no "Limpar filtros" while nothing is filtered', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      renderPage();

      await desktopRow('Escala de Louvor atualizada');
      expect(
        screen.queryByRole('button', {
          name: m.notification_filters_clear_all(),
        }),
      ).not.toBeInTheDocument();
    });

    it('pages "Carregar mais" under the current filters', async () => {
      getNotifications
        .mockResolvedValueOnce(page([updated], { nextCursor: 'older' }))
        .mockResolvedValueOnce(page([added]));
      renderPage('?category=schedules');

      await desktopRow('Escala de Louvor atualizada');
      await userEvent.click(
        screen.getByRole('button', { name: m.notification_load_more() }),
      );

      expect(getNotifications).toHaveBeenLastCalledWith({
        category: 'schedules',
        cursor: 'older',
      });
    });

    it("can't pick an Até before De, nor a De after Até", async () => {
      // The calendar opens on the runtime's own month, which now() cannot pin.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-26T12:00:00.000Z'));
      onTestFinished(() => void vi.useRealTimers());
      getNotifications.mockResolvedValue(page([updated]));
      const { router } = renderPage();

      await desktopRow('Escala de Louvor atualizada');
      await pickCalendarDate({
        user: userEvent.setup(),
        trigger: screen.getByRole('button', {
          name: `${m.notification_filter_period()} ${m.notification_filter_from()} ${m.notification_filter_from()}`,
        }),
        date: '2026-12-02',
      });
      await waitFor(() =>
        expect(router.state.location.search).toEqual({ from: '2026-12-02' }),
      );
      expect(getNotifications).toHaveBeenLastCalledWith({ from: '2026-12-02' });

      await userEvent.click(
        screen.getByRole('button', {
          name: `${m.notification_filter_period()} ${m.notification_filter_to()} ${m.notification_filter_to()}`,
        }),
      );
      expect(
        await screen.findByRole('button', {
          name: /terça-feira, 1 de dezembro de 2026$/,
        }),
      ).toBeDisabled();
      expect(
        screen.getByRole('button', {
          name: /quarta-feira, 2 de dezembro de 2026$/,
        }),
      ).toBeEnabled();
    });

    it('drops an Até before De from the address', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      renderPage('?from=2026-12-03&to=2026-12-01');

      await desktopRow('Escala de Louvor atualizada');
      expect(getNotifications).toHaveBeenCalledWith({ from: '2026-12-03' });
    });

    it('keeps a row read under "Só não lidas", dimmed, until the filters change', async () => {
      getNotifications.mockResolvedValue(page([updated, invitation]));
      const { queryClient } = renderPage('?unread=true');

      await markReadFromMenu(
        await desktopRow('Escala de Louvor atualizada'),
        'Escala de Louvor atualizada',
      );
      expect(markNotificationRead).toHaveBeenCalledWith('updated');

      // The next poll no longer lists it: the server only sends unread rows.
      getNotifications.mockResolvedValue(page([invitation]));
      await queryClient.refetchQueries({ queryKey: ['notifications'] });
      await waitFor(() =>
        expect(getNotifications).toHaveBeenLastCalledWith({ unread: 'true' }),
      );
      const kept = await desktopRow('Escala de Louvor atualizada');
      expect(kept).toHaveClass('opacity-60');
      expect(
        within(kept).queryByRole('button', {
          name: m.row_actions_menu_label({
            name: 'Escala de Louvor atualizada',
          }),
        }),
      ).not.toBeInTheDocument();
      expect(
        await desktopRow('Você foi convidado para servir em Recepção'),
      ).not.toHaveClass('opacity-60');

      await userEvent.click(
        screen.getByRole('combobox', {
          name: m.notification_filter_category(),
        }),
      );
      await userEvent.click(
        await screen.findByRole('option', {
          name: m.notification_category_ministries(),
        }),
      );
      await userEvent.click(
        screen.getByRole('combobox', {
          name: m.notification_filter_category(),
        }),
      );
      await userEvent.click(
        await screen.findByRole('option', {
          name: m.notification_filter_all(),
        }),
      );
      await waitFor(() =>
        expect(
          within(
            screen.getByRole('grid', { name: m.notification_inbox_title() }),
          ).queryByText('Escala de Louvor atualizada'),
        ).not.toBeInTheDocument(),
      );
    });

    it('says when nothing matches the filters, and clears them', async () => {
      getNotifications.mockImplementation(async (params) =>
        params ? page([]) : page([updated]),
      );
      const { router } = renderPage('?category=events');

      expect(
        await screen.findByText(m.notification_empty_filtered()),
      ).toBeVisible();
      expect(
        screen.queryByText(m.notification_empty_title()),
      ).not.toBeInTheDocument();
      const clears = screen.getAllByRole('button', {
        name: m.notification_filters_clear_all(),
      });
      await userEvent.click(clears[clears.length - 1] as HTMLElement);

      await waitFor(() => expect(router.state.location.search).toEqual({}));
      expect(await desktopRow('Escala de Louvor atualizada')).toBeVisible();
    });

    it('stores only the unfiltered inbox for offline use', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      renderPage('?category=schedules');

      await desktopRow('Escala de Louvor atualizada');
      expect(
        Object.keys(window.localStorage).filter((key) =>
          window.localStorage.getItem(key)?.includes('Louvor'),
        ),
      ).toEqual([]);
    });
  });

  describe('Faturamento', () => {
    const TURNED_OFF_TITLE = 'Desligamento concluído: Escala de voluntários';

    async function categoryOptions() {
      await userEvent.click(
        screen.getByRole('combobox', {
          name: m.notification_filter_category(),
        }),
      );
      return (await screen.findAllByRole('option')).map(
        (option) => option.textContent,
      );
    }

    it('is offered to who sees the bills, and filters by it', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([trialEnding, turnedOff('billing')]),
      );
      const { router } = renderPage();

      const trial = await desktopRow(
        'O teste grátis de Escala de voluntários termina em 09/12/2026',
      );
      expect(trial).toHaveTextContent('passa a custar R$ 50 por mês');
      expect(await desktopRow(TURNED_OFF_TITLE)).toHaveTextContent(
        'não cobram mais R$ 50 por mês',
      );
      expect(await categoryOptions()).toContain('Faturamento');
      await userEvent.click(
        screen.getByRole('option', { name: 'Faturamento' }),
      );
      await waitFor(() =>
        expect(getNotifications).toHaveBeenLastCalledWith({
          category: 'billing',
        }),
      );
      expect(router.state.location.search).toEqual({ category: 'billing' });
    });

    it('is not offered to an Admin, who reads the turn-off bell under Todos without an amount', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true }),
      );
      getNotifications.mockResolvedValue(page([turnedOff('manager')]));
      renderPage();

      const row = await desktopRow(TURNED_OFF_TITLE);
      expect(row).toHaveTextContent('O desligamento pedido aconteceu em');
      expect(row).not.toHaveTextContent('R$');
      expect(await categoryOptions()).not.toContain('Faturamento');
    });

    it('words the Lock, the unlock and an automatic turn-off, the manager’s copies with no money words', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      const locked = (audience: 'billing' | 'manager') =>
        ({
          id: `lock-${audience}`,
          kind: 'billing_lock_applied',
          category: 'billing',
          needsAction: false,
          data: {
            audience,
            lockedAt: '2027-01-25T03:00:00.000Z',
            churchTimezone: TIME_ZONE,
          },
          createdAt: '2027-01-25T03:00:00.000Z',
        }) as GetNotifications200ItemsItem;
      const automatic = (audience: 'billing' | 'manager') => {
        const bell = turnedOff(audience);
        return {
          ...bell,
          id: `automatic-${audience}`,
          data: { ...bell.data, reason: 'automatic' },
        } as GetNotifications200ItemsItem;
      };
      getNotifications.mockResolvedValue(
        page([
          locked('billing'),
          locked('manager'),
          {
            id: 'unlocked',
            kind: 'billing_unlocked',
            category: 'billing',
            needsAction: false,
            data: { unlockedAt: '2027-01-26T13:00:00.000Z' },
            createdAt: '2027-01-26T13:00:00.000Z',
          } as GetNotifications200ItemsItem,
          automatic('billing'),
          automatic('manager'),
        ]),
      );
      renderPage();

      const rowsTitled = async (title: string) => {
        await desktopRow(title);
        return within(await table())
          .getAllByRole('row')
          .filter((row) => within(row).queryByText(title));
      };
      const [lockToBilling, lockToManager] = await rowsTitled(
        'Os módulos pagos ficaram só para consulta',
      );
      expect(lockToBilling).toHaveTextContent(
        'Eles voltam ao normal assim que as faturas atrasadas forem pagas.',
      );
      expect(lockToManager).toHaveTextContent(
        'O Responsável e o Financeiro da igreja já foram avisados.',
      );
      expect(lockToManager).not.toHaveTextContent(/fatura|R\$/);
      expect(
        await desktopRow('Os módulos pagos voltaram ao normal.'),
      ).toHaveTextContent('Já dá para alterar tudo de novo.');
      expect(
        await desktopRow('Os módulos pagos voltaram ao normal.'),
      ).not.toHaveTextContent(/pagamento|confirmad/);
      const [offToBilling, offToManager] = await rowsTitled(
        'Desligado automaticamente: Escala de voluntários',
      );
      expect(offToBilling).toHaveTextContent(
        'Para ligá-lo de novo, primeiro pague as faturas atrasadas. As próximas faturas não cobram mais R$ 50 por mês.',
      );
      expect(offToManager).toHaveTextContent(
        'O módulo estava só para consulta e foi desligado em',
      );
      expect(offToManager).not.toHaveTextContent(/fatura|R\$/);
    });

    it('words the Courtesy ending notice: with a price, and with no paid Module and no Billing Profile', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      const ending = (id: string, until: string, data: object) =>
        ({
          id,
          kind: 'courtesy_ending',
          category: 'billing',
          needsAction: false,
          data: { until, firstBillOn: '2027-07-01', ...data },
          createdAt: '2027-05-31T11:00:00.000Z',
        }) as GetNotifications200ItemsItem;
      getNotifications.mockResolvedValue(
        page([
          ending('priced', '2027-06-30', {
            modules: [{ module: 'scheduling', priceReais: 99 }],
            hasBillingProfile: true,
          }),
          ending('nothing', '2027-06-29', {
            modules: [],
            hasBillingProfile: false,
          }),
        ]),
      );
      renderPage();

      expect(
        await desktopRow('A cortesia da igreja termina em 30/06/2027'),
      ).toHaveTextContent(
        'A partir de 01/07/2027 as faturas voltam: Escala de voluntários, R$ 99 por mês.',
      );
      expect(
        await desktopRow('A cortesia da igreja termina em 29/06/2027'),
      ).toHaveTextContent(
        'Nenhum módulo pago está ligado, então nada será cobrado. Adicione os dados de cobrança.',
      );
    });

    it('words the Range, price and Terms notices from their data', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([rangeApproaching, rangeCrossed, priceChange, termsAnnounced]),
      );
      renderPage();

      expect(
        await desktopRow('A igreja está perto da próxima faixa de membros'),
      ).toHaveTextContent(
        'A maior contagem deste mês chegou a 135 membros. Na faixa de 151 a 500 membros, o preço passa a ser: Escala de voluntários a R$ 99/mês.',
      );
      expect(
        await desktopRow('A igreja passou para a faixa de 151 a 500 membros'),
      ).toHaveTextContent(
        'A próxima fatura cobra R$ 99 por mês, em vez de R$ 50.',
      );
      expect(
        await desktopRow(
          'Novo preço de Escala de voluntários a partir da fatura de 01/02/2027',
        ),
      ).toHaveTextContent(
        'Na faixa até 150 membros, passa de R$ 50 para R$ 59 por mês.',
      );
      expect(
        await desktopRow('Nova versão dos Termos de uso: 2'),
      ).toHaveTextContent('Ela vale a partir de 20/01/2027.');
    });

    it('words the money events: the Bill issued, its payment and a failed attempt', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      const issued = { month: '2027-04-01', dueOn: '2027-04-10' };
      getNotifications.mockResolvedValue(
        page([
          moneyEvent('bill_issued', { ...issued, link: 'no-profile' }),
          moneyEvent('payment_confirmed', {
            month: '2027-04-01',
            paidOn: '2027-04-05',
          }),
          moneyEvent('payment_attempt_failed', {
            attemptedOn: '2027-04-10',
            nextAttemptOn: '2027-04-13',
          }),
        ]),
      );
      renderPage();

      expect(
        await desktopRow('Fatura de Abril 2027 emitida'),
      ).toHaveTextContent(
        'Valor de R$ 99,00, com vencimento em 10/04/2027. Para pagar, adicione os dados de cobrança em Faturamento.',
      );
      expect(
        await desktopRow('Pagamento da fatura de Abril 2027 confirmado'),
      ).toHaveTextContent('Recebemos R$ 99,00, pagos em 05/04/2027.');
      expect(
        await desktopRow('Não conseguimos cobrar a fatura'),
      ).toHaveTextContent(
        'A cobrança de R$ 99,00 em 10/04/2027 não foi paga. Vamos tentar de novo em 13/04/2027.',
      );
    });

    it.each([
      ['ready', 'A nota fiscal está pronta.'],
      ['later', 'A nota fiscal vai aparecer em Faturamento.'],
    ])('says of a payment’s nota fiscal that it is %s', async (invoice, words) => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([
          moneyEvent('payment_confirmed', {
            month: '2027-03-01',
            paidOn: '2027-03-05',
            invoice,
          }),
        ]),
      );
      renderPage();

      expect(
        await desktopRow('Pagamento da fatura de Março 2027 confirmado'),
      ).toHaveTextContent(`Recebemos R$ 99,00, pagos em 05/03/2027. ${words}`);
    });

    it('words the Grace Period notices: overdue, last notice, reopened and the debt reminder', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      const late = {
        month: '2027-01-01',
        dueOn: '2027-01-10',
        nothingToLock: false,
        hasPayer: true,
      };
      getNotifications.mockResolvedValue(
        page([
          moneyEvent(
            'bill_overdue',
            { ...late, stage: 'first', lockOn: null },
            'first',
          ),
          moneyEvent(
            'bill_overdue',
            { ...late, stage: 'last', lockOn: '2027-01-25' },
            'last',
          ),
          moneyEvent('bill_reopened', {
            month: '2027-02-01',
            nothingToLock: true,
            hasPayer: false,
          }),
          moneyEvent('debt_still_owed', {
            month: '2027-03-01',
            hasPayer: true,
          }),
          moneyEvent(
            'debt_still_owed',
            { month: '2027-04-01', hasPayer: false },
            'debt-no-payer',
          ),
        ]),
      );
      renderPage();

      expect(
        await desktopRow('A fatura de Janeiro 2027 está atrasada'),
      ).toHaveTextContent(
        'R$ 99,00, com vencimento em 10/01/2027. Se ela não for paga, os módulos pagos vão ficar só para consulta. Se você já pagou, desconsidere este aviso.',
      );
      expect(
        await desktopRow(
          'Último aviso: a fatura de Janeiro 2027 ainda não foi paga',
        ),
      ).toHaveTextContent(
        'R$ 99,00, com vencimento em 10/01/2027. Se ela não for paga antes de 25/01/2027, os módulos pagos ficam só para consulta a partir desse dia. O Pix conta na hora; o boleto pode levar alguns dias úteis.',
      );
      expect(
        await desktopRow('A fatura de Fevereiro 2027 voltou a ficar em aberto'),
      ).toHaveTextContent(
        'O pagamento de R$ 99,00 foi devolvido ou contestado, então a fatura precisa ser paga de novo. Nenhum módulo pode ser ligado até a fatura ser paga. Para pagar, adicione os dados de cobrança em Faturamento.',
      );
      const debtRows = within(await table())
        .getAllByRole('row')
        .filter((row) =>
          within(row).queryByText('Ainda há uma fatura em aberto'),
        );
      expect(debtRows).toHaveLength(2);
      const [withPayer, withoutPayer] = debtRows;
      expect(withPayer).toHaveTextContent(
        'A igreja ainda deve R$ 99,00. Nenhum módulo pode ser ligado até a fatura ser paga.',
      );
      expect(withPayer).not.toHaveTextContent('dados de cobrança');
      expect(withoutPayer).toHaveTextContent(
        'A igreja ainda deve R$ 99,00. Nenhum módulo pode ser ligado até a fatura ser paga. Para pagar, adicione os dados de cobrança em Faturamento.',
      );
    });

    it.each([
      {
        name: 'the Lock ahead, as the last notice says it',
        data: {
          stage: 'last',
          lockOn: '2027-01-05',
          toPay: { by: '2027-01-04', locked: false, hasOthers: false },
        },
        summary:
          'Pague R$ 99,00 até 04/01/2027 para os módulos pagos continuarem liberados.',
        details: [
          'R$ 99,00, com vencimento em 10/12/2026.',
          'Se ela não for paga antes de 05/01/2027, os módulos pagos ficam só para consulta a partir desse dia.',
          'O Pix conta na hora; o boleto pode levar alguns dias úteis.',
        ],
      },
      {
        name: 'its Lock day come, not locked yet',
        data: { toPay: { by: null, locked: false, hasOthers: false } },
        summary:
          'Pague R$ 99,00 agora para os módulos pagos não ficarem só para consulta.',
        details: [
          'R$ 99,00, com vencimento em 10/12/2026.',
          'Se ela não for paga, os módulos pagos vão ficar só para consulta.',
          'Se você já pagou, desconsidere este aviso.',
        ],
      },
      {
        name: 'locked, with another Bill late',
        data: { toPay: { by: null, locked: true, hasOthers: true } },
        summary:
          'Pague R$ 99,00 para os módulos pagos voltarem ao normal. Pague também as outras faturas atrasadas.',
        details: [
          'R$ 99,00, com vencimento em 10/12/2026.',
          'Se você já pagou, desconsidere este aviso.',
        ],
      },
      {
        name: 'nothing to lock',
        data: {
          nothingToLock: true,
          toPay: { by: null, locked: false, hasOthers: false },
        },
        summary: 'Pague R$ 99,00 para poder ligar módulos de novo.',
        details: [
          'R$ 99,00, com vencimento em 10/12/2026.',
          'Nenhum módulo pode ser ligado até a fatura ser paga.',
          'Se você já pagou, desconsidere este aviso.',
        ],
      },
      {
        name: 'no payer',
        data: {
          hasPayer: false,
          toPay: { by: '2027-01-04', locked: false, hasOthers: false },
        },
        summary:
          'Para pagar, adicione os dados de cobrança em Faturamento. Pague R$ 99,00 até 04/01/2027 para os módulos pagos continuarem liberados.',
        details: [
          'R$ 99,00, com vencimento em 10/12/2026.',
          'Se ela não for paga, os módulos pagos vão ficar só para consulta.',
          'Se você já pagou, desconsidere este aviso.',
        ],
      },
    ])('starts an unpaid Bill’s notice with what to do: $name', async ({
      data,
      summary,
      details,
    }) => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([
          moneyEvent('bill_overdue', {
            month: '2026-12-01',
            dueOn: '2026-12-10',
            stage: 'first',
            lockOn: null,
            nothingToLock: false,
            hasPayer: true,
            ...data,
          }),
        ]),
      );
      renderPage();

      const list = await mobileList();
      expect(within(list).getByText(summary)).toBeVisible();
      expect(within(list).getByText('Pagar')).toBeVisible();
      await userEvent.click(
        within(list).getByRole('button', {
          name: m.notification_details_expand(),
        }),
      );
      const [first = ''] = details;
      const shown = (await within(list).findByText(first)).closest('.grid');
      const lines = [...(shown?.children ?? [])].map((line) =>
        line.textContent?.replaceAll('\u00a0', ' '),
      );
      expect(lines).toEqual(details);
    });

    it('words a waived Bill with its month and amount, and nothing owed (spec #1554)', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([moneyEvent('bill_waived', { month: '2027-03-01' })]),
      );
      renderPage();

      expect(
        await desktopRow('A fatura de Março 2027 (R$ 99,00) foi dispensada.'),
      ).toHaveTextContent('Não há nada a pagar por ela.');
    });

    it('opens Faturamento from a money event', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([
          moneyEvent('payment_confirmed', {
            month: '2027-04-01',
            paidOn: '2027-04-05',
          }),
        ]),
      );
      const { router } = renderPage();

      const title = 'Pagamento da fatura de Abril 2027 confirmado';
      await userEvent.click(
        within(await desktopRow(title)).getByRole('button', {
          name: m.row_actions_view_label({ name: title }),
        }),
      );

      expect(markNotificationRead).toHaveBeenCalledWith('payment_confirmed');
      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/app/billing'),
      );
    });

    it('words the Pix Automático notices from their data', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([
          pixAutomaticUnavailable,
          paymentMethodStopped,
          paymentMethodOnFile,
        ]),
      );
      renderPage();

      expect(
        await desktopRow('O Pix Automático não vai pagar a fatura deste mês'),
      ).toHaveTextContent(
        'Pague a fatura com vencimento em 10/05/2027 por Pix ou boleto em Faturamento.',
      );
      expect(
        await desktopRow('O Pix Automático parou de funcionar'),
      ).toHaveTextContent('A autorização expirou.');
      expect(
        await desktopRow('Há uma forma de pagamento cadastrada'),
      ).toHaveTextContent('configurado antes de você se tornar o Responsável');
    });

    it('words the two data deletion warnings, the overdue line only with an overdue Bill', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(
        page([dataDeletionSoon, dataDeletionWeek]),
      );
      renderPage();

      const soon = await desktopRow(
        'Os dados de Escala de voluntários serão apagados em 02/03/2028',
      );
      expect(soon).toHaveTextContent(
        'O módulo Escala de voluntários está desligado. Para manter os dados, o Responsável ou um administrador pode ligar o módulo de novo em Módulos antes dessa data.',
      );
      expect(soon).not.toHaveTextContent('fatura em atraso');
      await userEvent.click(
        within(soon).getByRole('button', {
          name: m.notification_details_expand(),
        }),
      );
      expect(
        await within(await table()).findByText(
          'Serão apagados: as escalas e o histórico de quem serviu, a disponibilidade, os pedidos de troca e seus motivos, os horários em que cada ministério serve, os grupos da escala exportada, os tempos de preparo e encerramento e os avisos antigos da escala.',
        ),
      ).toBeInTheDocument();
      expect(
        await within(await table()).findByText(
          'Continuam: ministérios, pessoas, funções, setores, eventos e ciclos.',
        ),
      ).toBeInTheDocument();
      expect(
        await desktopRow(
          'Último aviso: os dados de Escala de voluntários serão apagados em 02/03/2028',
        ),
      ).toHaveTextContent(
        'Há uma fatura em atraso: pague-a para poder ligar o módulo.',
      );
    });

    it('has no control to mute it', async () => {
      callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
        callerCapabilitiesFixture({ isChurchAdmin: true, seesBills: true }),
      );
      getNotifications.mockResolvedValue(page([trialEnding]));
      renderPage('?category=billing');

      const title =
        'O teste grátis de Escala de voluntários termina em 09/12/2026';
      const row = await desktopRow(title);
      // The only switch on the page is "Só não lidas"; no row offers one.
      expect(
        screen.getAllByRole('switch').map((toggle) => toggle.textContent),
      ).toHaveLength(1);
      expect(
        screen.getByRole('switch', { name: m.notification_filter_unread() }),
      ).toBeVisible();
      expect(within(row).queryByRole('checkbox')).not.toBeInTheDocument();
      await userEvent.click(
        within(row).getByRole('button', {
          name: m.row_actions_menu_label({ name: title }),
        }),
      );
      expect(
        (await screen.findAllByRole('menuitem')).map(
          (item) => item.textContent,
        ),
      ).toEqual([m.notification_mark_read()]);
      expect(screen.queryByText(/silenciar|mute/i)).not.toBeInTheDocument();
    });
  });

  describe('below a desktop width', () => {
    it('puts the time in the text in place of its column', async () => {
      vi.spyOn(window, 'matchMedia').mockImplementation(
        (query: string) =>
          ({
            matches: false,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
          }) as MediaQueryList,
      );
      getNotifications.mockResolvedValue(page([invitation]));
      renderPage();

      const row = await desktopRow(
        'Você foi convidado para servir em Recepção',
      );
      expect(within(row).getByRole('rowheader')).toHaveTextContent(
        /\d{2}:\d{2}/,
      );
      expect(
        within(await table()).queryByRole('columnheader', {
          name: m.notification_column_when(),
        }),
      ).not.toBeInTheDocument();
    });
  });

  describe('filters on a phone', () => {
    beforeEach(() => {
      vi.spyOn(window, 'matchMedia').mockImplementation(
        (query: string) =>
          ({
            matches: false,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
          }) as MediaQueryList,
      );
    });

    it('keeps "Só não lidas" in view and the rest behind "Filtros" with a count', async () => {
      getNotifications.mockResolvedValue(page([updated]));
      const { router } = renderPage(
        '?unread=true&category=schedules&from=2026-12-01&to=2026-12-03',
      );

      expect(
        await screen.findByRole('switch', {
          name: m.notification_filter_unread(),
        }),
      ).toBeChecked();
      expect(
        screen.queryByRole('combobox', {
          name: m.notification_filter_category(),
        }),
      ).not.toBeInTheDocument();
      // Tipo and Período: Só não lidas is out in view, not behind the button.
      await userEvent.click(
        screen.getByRole('button', {
          name: `${m.notification_filters_open()}, ${m.notification_filters_active_other({ count: 2 })}`,
        }),
      );

      const drawer = await screen.findByRole('dialog', {
        name: m.notification_filters_open(),
      });
      await userEvent.click(
        within(drawer).getByRole('combobox', {
          name: m.notification_filter_category(),
        }),
      );
      await userEvent.click(
        await screen.findByRole('option', {
          name: m.notification_category_events(),
        }),
      );
      await waitFor(() =>
        expect(getNotifications).toHaveBeenLastCalledWith({
          unread: 'true',
          category: 'events',
          from: '2026-12-01',
          to: '2026-12-03',
        }),
      );

      await userEvent.click(
        within(drawer).getByRole('button', {
          name: m.notification_filters_clear(),
        }),
      );
      await waitFor(() =>
        expect(router.state.location.search).toEqual({ unread: true }),
      );
      await userEvent.click(
        within(drawer).getByRole('button', {
          name: m.notification_filters_done(),
        }),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: m.notification_filters_open() }),
        ).not.toBeInTheDocument(),
      );
      expect(
        screen.getByRole('button', { name: m.notification_filters_open() }),
      ).toBeVisible();
    });
  });
});
