import { m } from '@church/i18n/messages';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationBell } from '@/features/core/notifications/components/notification-bell';
import type {
  GetNotifications200,
  GetNotifications200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { renderWithProviders } from '@/tests/setup/render';
import { notificationsApi } from '@/utils/api-instances';

const mockNavigate = vi.fn();
const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '66666666-6666-4666-8666-666666666666';
const MINISTRY_ID = '22222222-2222-4222-8222-222222222222';
const INVITATION_ID = '33333333-3333-4333-8333-333333333333';

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    onClick,
  }: {
    children: ReactNode;
    to: string;
    onClick?: () => void;
  }) => (
    <a href={to} onClick={onClick}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
}));

vi.mock('@/utils/api-instances', () => ({
  notificationsApi: {
    getNotifications: vi.fn(),
    markNotificationRead: vi.fn().mockResolvedValue({ marked: true }),
  },
}));

vi.mock('sonner', () => ({ toast: { info: vi.fn(), error: vi.fn() } }));

const getNotifications = vi.mocked(notificationsApi.getNotifications);

// 13:10Z on the 2nd is 10:10 in São Paulo; "yesterday" is the 1st there.
const NOW = '2026-12-02T13:10:00.000Z';

const invitation: GetNotifications200ItemsItem = {
  id: 'notification-1',
  kind: 'ministry_invitation',
  category: 'ministries',
  needsAction: true,
  data: {
    ministryInvitationId: INVITATION_ID,
    ministryId: MINISTRY_ID,
    ministryName: 'Louvor',
    churchName: 'Igreja Graça',
    churchLogoUrl: null,
    churchAccent: null,
    churchTimezone: 'America/Sao_Paulo',
    inviterName: 'Ana Souza',
    ministryAccessLevel: 'volunteer',
    roleNames: ['Voz'],
    expiresAt: '2026-12-20T13:00:00.000Z',
  },
  // 00:10Z on the 2nd is 21:10 on the 1st in São Paulo.
  createdAt: '2026-12-02T00:10:00.000Z',
};

const published: GetNotifications200ItemsItem = {
  id: 'notification-2',
  kind: 'schedule_published',
  category: 'schedules',
  needsAction: false,
  data: {
    cycleId: MINISTRY_ID,
    cycleName: 'Dezembro',
    ministryId: MINISTRY_ID,
    ministryName: 'Recepção',
    churchTimezone: 'America/Sao_Paulo',
    shifts: [],
  },
  createdAt: '2026-12-02T12:42:00.000Z',
};

const page = (
  items: GetNotifications200ItemsItem[],
  unreadCount = items.length,
): GetNotifications200 => ({ items, unreadCount });

function renderBell() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  renderWithProviders(
    <CallerCapabilitiesScopeProvider churchId={CHURCH_ID} userId={USER_ID}>
      <NotificationBell />
    </CallerCapabilitiesScopeProvider>,
    { queryClient, churchTimezone: 'America/Sao_Paulo' },
  );
  return { queryClient };
}

const bellButton = (name: string | RegExp = /^Notificações/) =>
  screen.findByRole('button', { name });

async function openBell() {
  await userEvent.click(await bellButton());
}

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setTestClock({ instant: parseInstant({ value: NOW }) });
  });

  it('reads unread Notifications only and names the count on the button', async () => {
    getNotifications.mockResolvedValue(page([invitation, published], 3));
    renderBell();

    expect(await bellButton('Notificações, 3 não lidas')).toBeInTheDocument();
    expect(getNotifications).toHaveBeenCalledWith(
      expect.objectContaining({ unread: 'true' }),
    );
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('names the button plainly and shows no badge when nothing is unread', async () => {
    getNotifications.mockResolvedValue(page([]));
    renderBell();

    await waitFor(() => expect(getNotifications).toHaveBeenCalled());
    expect(await bellButton('Notificações')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('shows each row with its title, summary, when it arrived and the verb tag', async () => {
    getNotifications.mockResolvedValue(page([published, invitation]));
    renderBell();
    await openBell();

    const accept = await screen.findByRole('button', {
      name: /^Não lida:\s*Você foi convidado para servir em Louvor/,
    });
    expect(accept).toHaveTextContent(
      m.email_invitation_serve_body_inviter({
        inviterName: 'Ana Souza',
        ministryName: 'Louvor',
        churchName: 'Igreja Graça',
      }),
    );
    expect(accept).toHaveTextContent('Ontem, 21:10');
    expect(accept).toHaveTextContent('Aceitar');
    const today = screen.getByRole('button', {
      name: /^Não lida:\s*Escala de Recepção publicada/,
    });
    expect(today).toHaveTextContent('09:42');
    expect(today).not.toHaveTextContent('Aceitar');
    expect(
      screen.getByRole('link', { name: m.home_updates_see_all() }),
    ).toHaveAttribute('href', '/app/notifications');
  });

  it('drops the verb tag of an open row once it is answered elsewhere', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    const { queryClient } = renderBell();
    await openBell();
    const row = () => screen.getByRole('button', { name: /servir em Louvor/ });
    await waitFor(() => expect(row()).toHaveTextContent('Aceitar'));

    getNotifications.mockResolvedValue(
      page([{ ...invitation, needsAction: false }]),
    );
    await queryClient.refetchQueries({ queryKey: ['notifications'] });

    await waitFor(() => expect(row()).not.toHaveTextContent('Aceitar'));
  });

  it('separates the title, summary, time and tag in what the row says', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    renderBell();
    await openBell();

    expect(
      await screen.findByRole('button', { name: /Você foi convidado/ }),
    ).toHaveAccessibleName(
      `${m.notification_unread_badge()}: Você foi convidado para servir em Louvor. ${m.email_invitation_serve_body_inviter({ inviterName: 'Ana Souza', ministryName: 'Louvor', churchName: 'Igreja Graça' })} Ontem, 21:10 ${m.notification_action_accept()}`,
    );
  });

  it('gives the open window the name written on it', async () => {
    renderBell();
    await userEvent.click(await screen.findByRole('button', { name: /Notif/ }));

    expect(
      await screen.findByRole('dialog', { name: m.notification_bell_label() }),
    ).toBeInTheDocument();
  });

  it('goes straight to the target, marks the row read and closes, with no detail modal', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    renderBell();
    await openBell();

    await userEvent.click(
      await screen.findByRole('button', {
        name: /^Não lida:\s*Você foi convidado/,
      }),
    );

    expect(notificationsApi.markNotificationRead).toHaveBeenCalledWith(
      'notification-1',
    );
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/app/invitations/ministry/$invitationId',
      params: { invitationId: INVITATION_ID },
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(screen.queryByText(/Você foi convidado/)).not.toBeInTheDocument(),
    );
  });

  it('keeps a row read while open, dimmed, and adds new unread rows from polling', async () => {
    getNotifications.mockResolvedValue(page([invitation]));
    const { queryClient } = renderBell();
    await openBell();
    await screen.findByRole('button', {
      name: /^Não lida:\s*Você foi convidado/,
    });

    // Read elsewhere, and a new one arrives: the next poll.
    getNotifications.mockResolvedValue(page([published]));
    await queryClient.refetchQueries({ queryKey: ['notifications'] });

    expect(
      await screen.findByRole('button', { name: /^Não lida:\s*Escala/ }),
    ).toBeInTheDocument();
    const kept = screen.getByRole('button', { name: /^Você foi convidado/ });
    expect(kept).toHaveClass('opacity-60');

    // Closing drops it; opening again shows only what is unread.
    await userEvent.click(await bellButton());
    await openBell();
    expect(
      await screen.findByRole('button', { name: /^Não lida:\s*Escala/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Você foi convidado/)).not.toBeInTheDocument();
  });

  it('puts a row polled in from past the 50-row cap in the server order, not on top', async () => {
    // 51 unread, one minute apart: row 51 is the newest, row 1 the oldest.
    const rows = Array.from({ length: 51 }, (_, index) => {
      const n = String(index + 1).padStart(2, '0');
      return {
        ...published,
        id: `notification-${n}`,
        data: { ...published.data, ministryName: `Ministério ${n}` },
        createdAt: new Date(
          Date.parse('2026-12-02T10:00:00.000Z') + index * 60_000,
        ).toISOString(),
      };
    }).reverse();
    getNotifications.mockResolvedValue(page(rows.slice(0, 50), 51));
    const { queryClient } = renderBell();
    await openBell();
    await screen.findByRole('button', { name: /Ministério 51/ });

    // Row 51 read elsewhere: the next poll reaches down to row 1.
    getNotifications.mockResolvedValue(page(rows.slice(1), 50));
    await queryClient.refetchQueries({ queryKey: ['notifications'] });

    await screen.findByRole('button', { name: /Ministério 01/ });
    const order = screen
      .getAllByRole('button', { name: /Ministério \d\d/ })
      .map((row) => row.getAttribute('aria-label') ?? row.textContent ?? '')
      .map((name) => name.match(/Ministério (\d\d)/)?.[1]);
    expect(order).toEqual(
      Array.from({ length: 51 }, (_, index) =>
        String(51 - index).padStart(2, '0'),
      ),
    );
  });

  it('says everything is read, with a way to every Notification', async () => {
    getNotifications.mockResolvedValue(page([]));
    renderBell();
    await openBell();

    const empty = await screen.findByText(m.notification_bell_all_read(), {
      exact: false,
    });
    expect(
      within(empty).getByRole('link', { name: m.home_updates_see_all() }),
    ).toHaveAttribute('href', '/app/notifications');
  });

  it('opens the Cycle-preserving picker for a Cycle ready in several Ministries', async () => {
    const cycleId = '44444444-4444-4444-8444-444444444444';
    const kidsId = '55555555-5555-4555-8555-555555555555';
    getNotifications.mockResolvedValue(
      page([
        {
          id: 'notification-3',
          kind: 'cycle_ready_to_prepare',
          category: 'schedules',
          needsAction: true,
          data: {
            cycleId,
            cycleName: 'Outubro',
            cycleStartDate: '2026-10-12',
            cycleEndDate: '2026-10-25',
            eventCount: 2,
            ministries: [
              { id: MINISTRY_ID, name: 'Louvor' },
              { id: kidsId, name: 'Kids' },
            ],
          },
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      ]),
    );
    renderBell();
    await openBell();

    const row = await screen.findByRole('button', {
      name: /Hora de preparar Outubro/,
    });
    expect(row).toHaveTextContent('Preparar');
    await userEvent.click(row);

    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/app/schedules',
      search: { cycleId, ministryIds: `${MINISTRY_ID},${kidsId}` },
    });
  });

  it('falls back to the Notifications page with feedback for a kind this build cannot open', async () => {
    getNotifications.mockResolvedValue(
      page([
        {
          ...invitation,
          kind: 'future_kind',
        } as unknown as GetNotifications200ItemsItem,
      ]),
    );
    renderBell();
    await openBell();

    const row = await screen.findByRole('button', {
      name: new RegExp(m.notification_unknown_title()),
    });
    expect(row).not.toHaveTextContent('Aceitar');
    await userEvent.click(row);

    expect(mockNavigate).toHaveBeenCalledWith({ to: '/app/notifications' });
    expect(toast.info).toHaveBeenCalledWith(m.notification_open_unavailable());
  });
});
