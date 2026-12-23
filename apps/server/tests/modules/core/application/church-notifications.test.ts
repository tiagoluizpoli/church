import { type Instant, resetClock, setTestClock } from '@lunalabs/time';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { UndoWindow } from '@/modules/core/domain/contracts/application/undo-window';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';

const churchId = ChurchId.from('11111111-1111-4111-8111-111111111111');
const userId = UserId.from('user-1');
const ministryInvitationId = '22222222-2222-4222-8222-222222222222';

async function queuedPayload(identity: Record<string, unknown>) {
  const enqueueNotification = vi.fn();
  const notifications = new ChurchNotifications({
    schemas: coreNotificationRequestDataSchemas,
    outboxRepository: { enqueueNotification } as never,
    churchIdentity: { snapshot: vi.fn().mockResolvedValue(identity) },
    namedFields: notificationNamedFields,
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
      schemas: coreNotificationRequestDataSchemas,
      outboxRepository: { enqueueNotification } as never,
      churchIdentity: {
        snapshot: vi
          .fn()
          .mockResolvedValue({ churchLogoUrl: null, churchAccent: null }),
      },
      namedFields: notificationNamedFields,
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

describe('the enqueue each Module is given (type-checked)', () => {
  const dependencies = {
    outboxRepository: { enqueueNotification: vi.fn() } as never,
    churchIdentity: { snapshot: vi.fn() },
  };
  const core = new ChurchNotifications({
    ...dependencies,
    schemas: coreNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  const scheduling = new ChurchNotifications({
    ...dependencies,
    schemas: schedulingNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  const base = { tx: undefined as never, to: [{ userId, churchId }] };
  const ids = {
    checkId: '33333333-3333-4333-8333-333333333333',
    cycleId: '44444444-4444-4444-8444-444444444444',
    ministryId: '55555555-5555-4555-8555-555555555555',
  };

  it("refuses a kind or data that is not the Module's own", () => {
    const refused = [
      () =>
        core.enqueue({
          ...base,
          // @ts-expect-error: an unknown kind.
          kind: 'assignment_added',
          data: {},
        }),
      () =>
        core.enqueue({
          ...base,
          // @ts-expect-error: Core queuing a Scheduling kind.
          kind: 'availability_opened',
          data: ids,
        }),
      () =>
        scheduling.enqueue({
          ...base,
          // @ts-expect-error: Scheduling queuing a Core kind.
          kind: 'ministry_invitation',
          data: { ministryInvitationId },
        }),
      () =>
        scheduling.enqueue({
          ...base,
          kind: 'availability_opened',
          // @ts-expect-error: a missing field (the check).
          data: { cycleId: ids.cycleId, ministryId: ids.ministryId },
        }),
      () =>
        core.enqueue({
          ...base,
          kind: 'ministry_invitation',
          data: {
            ministryInvitationId,
            // @ts-expect-error: an extra field.
            ministryName: 'Kids',
          },
        }),
      () =>
        core.enqueue({
          ...base,
          kind: 'ministry_leader_level_changed',
          data: {
            membershipId: ids.checkId,
            ministryId: ids.ministryId,
            // @ts-expect-error: a field of the wrong type.
            ministryAccessLevel: 1,
          },
        }),
      () =>
        scheduling.enqueue({
          ...base,
          kind: 'cycle_ready_to_prepare',
          // @ts-expect-error: another kind's data (an availability notice's).
          data: ids,
        }),
    ];

    expect(refused).toHaveLength(7);
  });

  it('refuses a stored schema without the Church identity', () => {
    const build = () =>
      new ChurchNotifications({
        ...dependencies,
        // @ts-expect-error: the logo URL and accent are required on every kind.
        schemas: { opened: z.object({ checkId: z.uuid() }) },
        namedFields: notificationNamedFields,
      });

    expect(build).toBeTypeOf('function');
  });
});
