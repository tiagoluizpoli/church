import { type Instant, resetClock, setTestClock } from '@lunalabs/time';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChurchNotifications } from '@/application/church-notifications';
import { ChurchId, UndoKey, UserId } from '@/domain/branded-ids';
import type { UndoWindow } from '@/domain/contracts/application/undo-window';

const churchId = ChurchId.from('11111111-1111-4111-8111-111111111111');
const userId = UserId.from('user-1');
const ministryInvitationId = '22222222-2222-4222-8222-222222222222';

async function queuedPayload(identity: Record<string, unknown>) {
  const enqueueNotification = vi.fn();
  const notifications = new ChurchNotifications({
    outboxRepository: { enqueueNotification } as never,
    churchIdentity: { snapshot: vi.fn().mockResolvedValue(identity) },
  });
  await notifications.enqueue({
    tx: undefined as never,
    kind: 'ministry_invitation',
    to: [{ userId, churchId }],
    data: { ministryInvitationId },
  });
  return enqueueNotification.mock.calls[0]?.[0].payload;
}

describe('ChurchNotifications ministry_invitation locality', () => {
  it('freezes the snapshotted Main Address locality into the queued request', async () => {
    const payload = await queuedPayload({
      churchLogoUrl: null,
      churchAccent: null,
      churchLocality: 'Centro, Campinas/SP',
    });

    expect(payload.data.churchLocality).toBe('Centro, Campinas/SP');
  });

  it('adds nothing without an address', async () => {
    const payload = await queuedPayload({
      churchLogoUrl: null,
      churchAccent: null,
    });

    expect(payload.data).toEqual({
      ministryInvitationId,
      churchLogoUrl: null,
      churchAccent: null,
    });
  });
});

describe('ChurchNotifications held enqueue', () => {
  const now = '2026-12-05T12:00:00.000Z' as Instant;
  const window: UndoWindow = {
    undoKey: UndoKey.from('33333333-3333-4333-8333-333333333333'),
    endsAt: '2026-12-05T12:00:10.000Z' as Instant,
  };

  beforeEach(() => setTestClock({ instant: now }));
  afterEach(() => resetClock());

  async function queuedRows(hold?: UndoWindow) {
    const enqueueNotification = vi.fn();
    const notifications = new ChurchNotifications({
      outboxRepository: { enqueueNotification } as never,
      churchIdentity: {
        snapshot: vi
          .fn()
          .mockResolvedValue({ churchLogoUrl: null, churchAccent: null }),
      },
    });
    await notifications.enqueue({
      tx: undefined as never,
      kind: 'ministry_invitation',
      to: [
        { userId, churchId },
        { userId: UserId.from('user-2'), churchId },
      ],
      data: { ministryInvitationId },
      hold,
    });
    return enqueueNotification.mock.calls.map(([row]) => row);
  }

  it('makes every row of a held action due when its undo window ends, tagged with its key', async () => {
    const rows = await queuedRows(window);

    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.scheduledFor).toEqual(new Date('2026-12-05T12:00:10.000Z'));
      expect(row.undoKey).toBe('33333333-3333-4333-8333-333333333333');
    }
  });

  it('makes an unheld row due at once, with no undo key', async () => {
    const rows = await queuedRows();

    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.scheduledFor).toEqual(new Date('2026-12-05T12:00:00.000Z'));
      expect(row.undoKey).toBeUndefined();
    }
  });
});
