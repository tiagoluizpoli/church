import { overwriteGetLocale } from '@church/i18n/runtime';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  openNotification,
  resolveNotificationDestination,
  resolveNotificationLinks,
} from '@/features/core/notifications/lib/notification-navigation';
import { renderNotification } from '@/features/core/notifications/lib/notification-render';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import { notificationCatalog as catalog } from '@/routes/app/-notification-catalog';

vi.mock('sonner', () => ({ toast: { info: vi.fn() } }));

const TRANSFER_ID = '5f000000-0000-4000-8000-000000000001';

const facts = {
  ownershipTransferId: TRANSFER_ID,
  requesterName: 'Olga Ramos',
  receiverName: 'Pedro Lima',
  receiverMemberId: 'member-pedro',
  // 12:00 UTC is 09:00 in São Paulo.
  effectiveAt: '2026-12-21T12:00:00.000Z',
  churchTimezone: 'America/Sao_Paulo',
};

type Audience = 'requester' | 'receiver';
type Moment = 'started' | 'completed' | 'cancelled';

interface NoticeInput {
  moment: Moment;
  audience: Audience;
  extra?: Record<string, unknown>;
}

function notice({
  moment,
  audience,
  extra = {},
}: NoticeInput): GetNotifications200ItemsItem {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    kind: `ownership_transfer_${moment}`,
    category: 'church',
    createdAt: '2026-12-20T12:00:00.000Z',
    data: {
      ...facts,
      audience,
      ...(moment === 'cancelled' && { cancelReason: 'by_owner' }),
      ...extra,
    },
  } as GetNotifications200ItemsItem;
}

const words = (input: NoticeInput) => {
  const { title, summary, action } = renderNotification({
    item: notice(input),
    catalog,
  });
  return { title, summary, action };
};

const RECEIVER_ACCESS = {
  to: '/app/people/$memberId/access',
  params: { memberId: 'member-pedro' },
};

afterEach(() => {
  overwriteGetLocale(() => 'pt-BR');
});

describe('the Ownership Transfer Notifications read', () => {
  it.each([
    [
      'started',
      'requester',
      'Pedro Lima passa a ser Responsável em 21/12/2026 09:00',
      'Até lá, você pode cancelar na aba Acesso e configurações de Pedro Lima.',
    ],
    [
      'started',
      'receiver',
      'Você passa a ser Responsável em 21/12/2026 09:00',
      'Olga Ramos vai passar a igreja para você.',
    ],
    [
      'completed',
      'requester',
      'Pedro Lima agora é Responsável',
      'Você continua na igreja como Administrador.',
    ],
    [
      'completed',
      'receiver',
      'Agora você é Responsável',
      'Olga Ramos passou a igreja para você.',
    ],
    [
      'cancelled',
      'requester',
      'Passagem para Pedro Lima cancelada',
      'Você cancelou a passagem.',
    ],
    [
      'cancelled',
      'receiver',
      'Passagem para você cancelada',
      'Olga Ramos cancelou a passagem.',
    ],
  ] as const)('%s, to the %s, in Portuguese', (moment, audience, title, summary) => {
    expect(words({ moment, audience })).toEqual({
      title,
      summary,
      action: undefined,
    });
  });

  it.each([
    [
      'requester',
      { cancelledByName: 'Ana Souza' },
      'Ana Souza cancelou a passagem.',
    ],
    [
      'receiver',
      { cancelledByName: 'Ana Souza' },
      'Ana Souza cancelou a passagem.',
    ],
    [
      'requester',
      { cancelReason: 'owner_changed' },
      'Foi cancelada porque você não é mais Responsável.',
    ],
    [
      'receiver',
      { cancelReason: 'owner_changed' },
      'Foi cancelada porque Olga Ramos não é mais Responsável.',
    ],
    [
      'requester',
      { cancelReason: 'receiver_left', receiverMemberId: null },
      'Foi cancelada porque Pedro Lima saiu da igreja.',
    ],
  ] as const)('cancelled, to the %s, says why (%o)', (audience, extra, summary) => {
    expect(words({ moment: 'cancelled', audience, extra }).summary).toBe(
      summary,
    );
  });

  it('reads in English', () => {
    overwriteGetLocale(() => 'en');

    expect(words({ moment: 'started', audience: 'requester' })).toEqual({
      title: 'Pedro Lima becomes Owner on 21/12/2026 09:00',
      summary:
        "Until then, you can cancel it on Pedro Lima's Access and settings tab.",
      action: undefined,
    });
  });
});

describe('where they lead', () => {
  it.each([
    ['started', 'requester'],
    ['completed', 'requester'],
    ['cancelled', 'requester'],
    ['completed', 'receiver'],
  ] as const)('%s, to the %s, opens the receiver’s Acesso tab', (moment, audience) => {
    expect(
      resolveNotificationDestination({
        item: notice({ moment, audience }),
        catalog,
      }),
    ).toEqual({ target: RECEIVER_ACCESS, isFallback: false });
  });

  it.each([
    ['started', 'receiver', {}],
    ['cancelled', 'receiver', {}],
    ['cancelled', 'requester', { receiverMemberId: null }],
  ] as const)('%s, to the %s, opens nothing (%o)', (moment, audience, extra) => {
    const item = notice({ moment, audience, extra });

    expect(resolveNotificationDestination({ item, catalog })).toEqual({
      target: null,
      isFallback: false,
    });
    expect(resolveNotificationLinks({ item, catalog })).toEqual([]);
  });

  describe('one that opens nothing', () => {
    const item = notice({ moment: 'started', audience: 'receiver' });
    const markRead = vi.fn();
    const navigate = vi.fn();

    beforeEach(() => {
      markRead.mockClear();
      navigate.mockClear();
      vi.mocked(toast.info).mockClear();
    });

    it('opens the Notifications page from the bell or Home, read', () => {
      openNotification({ item, catalog, markRead, navigate });

      expect(markRead).toHaveBeenCalledWith(item.id);
      expect(navigate).toHaveBeenCalledWith({ to: '/app/notifications' });
      expect(toast.info).not.toHaveBeenCalled();
    });

    it('stays where it is on the Notifications page, read', () => {
      openNotification({ item, catalog, markRead, navigate, onInbox: true });

      expect(markRead).toHaveBeenCalledWith(item.id);
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});

describe('the Igreja category', () => {
  it('is named Igreja, with its own chip', () => {
    const { church } = catalog.categories;

    expect(church.label()).toBe('Igreja');
    expect(church.tone).toBe('church');
  });
});
