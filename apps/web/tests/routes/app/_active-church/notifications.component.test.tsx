import { m } from '@church/i18n/messages';
import { parseInstant, setTestClock } from '@church/time';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetNotifications200,
  GetNotifications200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';
import {
  callerCapabilitiesApiMock,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';
import { notificationsApi } from '@/utils/api-instances';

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
  data: {
    ministryInvitationId: INVITATION_ID,
    ministryId: ID,
    ministryName: 'Recepção',
  },
  createdAt: '2026-12-02T15:00:00.000Z',
};

/** Read, Tuesday the 1st: nothing more to show, so no chevron. */
const added: GetNotifications200ItemsItem = {
  id: 'added',
  kind: 'ministry_added',
  category: 'ministries',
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

const page = (
  items: GetNotifications200ItemsItem[],
  extra: Partial<GetNotifications200> = {},
): GetNotifications200 => ({
  items,
  unreadCount: items.filter(({ readAt }) => readAt == null).length,
  ...extra,
});

function renderPage() {
  return renderRoute({
    initialPath: '/app/notifications',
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

describe('Notifications page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setTestClock({ instant: parseInstant({ value: NOW }) });
    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ hasVolunteerMembership: true }),
    );
    markNotificationRead.mockResolvedValue({ marked: true });
    markAllNotificationsRead.mockResolvedValue({ marked: true });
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
        expect.stringContaining('Você foi convidado para Recepção'),
        'Terça, 1 de dez.',
        expect.stringContaining('Você agora faz parte de Mídia'),
      ],
    );
    expect(within(rows[1] as HTMLElement).getByText('09:42')).toBeVisible();
    expect(getNotifications).toHaveBeenCalledWith();
  });

  it('marks a row read and goes to its target on a click', async () => {
    getNotifications.mockResolvedValue(page([updated, invitation]));
    const { router } = renderPage();

    const row = await desktopRow('Você foi convidado para Recepção');
    await userEvent.click(
      within(row).getByRole('button', {
        name: /Você foi convidado para Recepção/,
      }),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('invitation');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/app/invitations/ministry/${INVITATION_ID}`,
      ),
    );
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

    expect(
      within(await desktopRow('Você agora faz parte de Mídia')).queryByRole(
        'button',
        { name: m.notification_mark_read() },
      ),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(await desktopRow('Escala de Louvor atualizada')).getByRole(
        'button',
        {
          name: m.notification_mark_read(),
        },
      ),
    );

    expect(markNotificationRead).toHaveBeenCalledWith('updated');
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('grid', { name: m.notification_inbox_title() }),
        ).queryByRole('button', { name: m.notification_mark_read() }),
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
    expect(
      within(readCard as HTMLElement).queryByRole('group', {
        name: m.notification_column_actions(),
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

  it('moves focus to the row\'s open action once "Marcar como lida" goes away', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    renderPage();

    const markRead = within(
      await desktopRow('Você foi convidado para Recepção'),
    ).getByRole('button', { name: m.notification_mark_read() });
    await userEvent.click(markRead);

    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName(
        /Você foi convidado para Recepção/,
      ),
    );
  });

  it('separates the title, summary and tag in what the open action says', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    renderPage();

    const row = await desktopRow('Você foi convidado para Recepção');
    expect(
      within(row).getByRole('button', { name: /Você foi convidado/ }),
    ).toHaveAccessibleName(
      `${m.notification_unread_badge()}: Você foi convidado para Recepção. ${m.notification_ministry_invitation_body({ ministryName: 'Recepção' })} ${m.notification_action_accept()}`,
    );
  });
});
