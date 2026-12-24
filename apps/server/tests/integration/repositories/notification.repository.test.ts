import { randomUUID } from 'node:crypto';
import { ministry, notification, outboxMessage } from '@church/db';
import { NotificationId } from '@lunalabs/notifications';
import { parseInstant } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { inboxKinds } from '@/main/di/notification-kinds';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { NotificationPayload } from '@/modules/core/domain/notification-kinds';
import { DrizzleNotificationRepository } from '@/modules/core/infrastructure/repositories/drizzle-notification.repository';
import { buildUser } from '@/seeds/builders/identity';
import { buildNotification } from '@/seeds/builders/notification';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

const db = schedulingTestDb;
const repo = new DrizzleNotificationRepository({ db, inboxKinds });

function invitation({
  ministryId,
  name,
}: {
  ministryId: string;
  name: string;
}): NotificationPayload {
  return {
    kind: 'ministry_invitation',
    data: {
      ministryInvitationId: randomUUID(),
      ministryId,
      ministryName: name,
      churchName: 'Igreja Graça',
      churchLogoUrl: null,
      churchAccent: null,
      churchTimezone: 'America/Sao_Paulo',
      inviterName: 'Lídia',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Recepção'],
      expiresAt: parseInstant({ value: '2026-12-20T13:00:00.000Z' }),
    },
  };
}

async function seedInboxes() {
  const seed = await seedSchedulingPhase3Base();
  await buildUser({
    db,
    id: 'other-user',
    name: 'Other',
    email: 'other@test.com',
  });
  const owner = {
    userId: UserId.from(seed.adminUserId),
    churchId: ChurchId.from(seed.churchAId),
  };
  // The same owner as the package addresses it: User as recipient, Church as scope.
  const inbox = { recipientId: owner.userId, scopeId: owner.churchId };
  return { seed, owner, inbox };
}

describe('DrizzleNotificationRepository', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('pages newest first without losing equal-Instant rows', async () => {
    const { seed, owner, inbox } = await seedInboxes();
    const sameInstant = parseInstant({ value: '2026-07-01T10:00:00.000Z' });
    for (let i = 0; i < 5; i++) {
      await buildNotification({
        db,
        ...owner,
        createdAt: sameInstant,
        payload: invitation({
          ministryId: seed.ministryAId,
          name: `Same ${i}`,
        }),
      });
    }
    await buildNotification({
      db,
      ...owner,
      createdAt: parseInstant({ value: '2026-07-02T10:00:00.000Z' }),
      payload: invitation({ ministryId: seed.ministryAId, name: 'Newest' }),
    });

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await repo.list({ ...inbox, cursor, limit: 2 });
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
    } while (cursor);

    expect(new Set(seen).size).toBe(6);
    expect(seen).toHaveLength(6);
    const first = await repo.list({ ...inbox, limit: 1 });
    expect(first.items[0]?.payload.data).toMatchObject({
      ministryName: 'Newest',
    });
  });

  it('counts unread across the whole inbox, not only the loaded page', async () => {
    const { seed, owner, inbox } = await seedInboxes();
    for (let i = 0; i < 3; i++) {
      await buildNotification({
        db,
        ...owner,
        createdAt: parseInstant({ value: `2026-07-0${i + 1}T10:00:00.000Z` }),
        payload: invitation({ ministryId: seed.ministryAId, name: `N${i}` }),
      });
    }

    const page = await repo.list({ ...inbox, limit: 1 });

    expect(page.items).toHaveLength(1);
    expect(await repo.countUnread(inbox)).toBe(3);
  });

  it('keeps the first read Instant when read twice and refuses a foreign owner', async () => {
    const { seed, owner, inbox } = await seedInboxes();
    const row = await buildNotification({
      db,
      ...owner,
      createdAt: parseInstant({ value: '2026-07-01T10:00:00.000Z' }),
      payload: invitation({ ministryId: seed.ministryAId, name: 'Mine' }),
    });
    const notificationId = NotificationId.from(row.id);

    expect(
      await repo.markRead({
        ...inbox,
        recipientId: UserId.from('other-user'),
        notificationId,
      }),
    ).toBe(false);
    expect(
      await repo.markRead({
        ...inbox,
        scopeId: ChurchId.from(seed.churchBId),
        notificationId,
      }),
    ).toBe(false);
    expect(await repo.markRead({ ...inbox, notificationId })).toBe(true);
    const [first] = await db
      .select()
      .from(notification)
      .where(eq(notification.id, row.id));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await repo.markRead({ ...inbox, notificationId })).toBe(true);
    const [second] = await db
      .select()
      .from(notification)
      .where(eq(notification.id, row.id));

    expect(first?.readAt).toBeInstanceOf(Date);
    expect(second?.readAt).toEqual(first?.readAt);
  });

  it('marks all unloaded rows read for the caller in their Church only', async () => {
    const { seed, owner, inbox } = await seedInboxes();
    const base = {
      db,
      createdAt: parseInstant({ value: '2026-07-01T10:00:00.000Z' }),
    };
    const payload = invitation({ ministryId: seed.ministryAId, name: 'X' });
    for (let i = 0; i < 3; i++)
      await buildNotification({ ...base, ...owner, payload });
    await buildNotification({
      ...base,
      ...owner,
      churchId: ChurchId.from(seed.churchBId),
      payload,
    });
    await buildNotification({
      ...base,
      ...owner,
      userId: UserId.from('other-user'),
      payload,
    });

    await repo.markAllRead(inbox);
    await repo.markAllRead(inbox);

    expect(await repo.countUnread(inbox)).toBe(0);
    expect(
      await repo.countUnread({
        ...inbox,
        scopeId: ChurchId.from(seed.churchBId),
      }),
    ).toBe(1);
    expect(
      await repo.countUnread({
        ...inbox,
        recipientId: UserId.from('other-user'),
      }),
    ).toBe(1);
  });

  it('creates idempotently on the source outbox id and never resets read state', async () => {
    const { seed, inbox } = await seedInboxes();
    const sourceOutboxId = randomUUID();
    const claimToken = randomUUID();
    const payload = invitation({ ministryId: seed.ministryAId, name: 'Once' });
    await db.insert(outboxMessage).values({
      id: sourceOutboxId,
      churchId: seed.churchAId,
      kind: 'notification',
      status: 'processing',
      claimToken,
      payload: {},
      scheduledFor: new Date('2026-07-01T10:00:00.000Z'),
      correlationId: randomUUID(),
    });

    const ministryIds = [seed.ministryAId];

    const created = await repo.create({
      ...inbox,
      payload,
      tags: ministryIds,
      sourceOutboxId,
      claimToken,
    });
    await repo.markRead({ ...inbox, notificationId: created.id });
    const replay = await repo.create({
      ...inbox,
      payload: invitation({ ministryId: seed.ministryAId, name: 'Renamed' }),
      tags: ministryIds,
      sourceOutboxId,
      claimToken,
    });

    expect(replay.id).toBe(created.id);
    expect(replay.payload.data).toMatchObject({ ministryName: 'Once' });
    expect(replay.readAt).toBeDefined();
    expect((await repo.list({ ...inbox, limit: 10 })).items).toHaveLength(1);
  });

  it('keeps history when a scheduling object it mentions is deleted', async () => {
    const { seed, owner, inbox } = await seedInboxes();
    await buildNotification({
      db,
      ...owner,
      createdAt: parseInstant({ value: '2026-07-01T10:00:00.000Z' }),
      payload: invitation({ ministryId: seed.ministryAId, name: 'Gone soon' }),
    });

    await db.delete(ministry).where(eq(ministry.id, seed.ministryAId));

    expect((await repo.list({ ...inbox, limit: 10 })).items).toHaveLength(1);
  });
});
