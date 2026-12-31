import { randomUUID } from 'node:crypto';
import { notification } from '@church/db';
import { type Instant, toDate } from '@lunalabs/time';
import {
  notificationMinistryIds,
  notificationNamedFields,
} from '../../src/main/di/notification-kinds';
import type { SeedWriter } from '../recipe';
import {
  requireInsertedRow,
  requireInsertedRows,
} from './require-inserted-row';
import type { NotificationPayload } from '@/modules/core/domain/notification-kinds';
import { resolveNamedPeople } from '@/modules/core/domain/services/notifications/named-people';
import type { NamedRoles } from '@/modules/core/domain/services/notifications/named-people.types';

export type SeededNotification = typeof notification.$inferSelect;

export interface BuildNotificationInput {
  db: SeedWriter;
  userId: string;
  churchId: string;
  /** Explicit, so a graph never depends on the wall clock at load time. */
  createdAt: Instant;
  payload: NotificationPayload;
  /** Who plays each part its kind declares, as the product's `enqueue` takes it. */
  named?: NamedRoles;
  id?: string;
  /** Defaults to a fresh id; pass one to model a replay of the same outbox row. */
  sourceOutboxId?: string;
  /** When the member opened it; absent leaves it unread. */
  readAt?: Instant;
}

/**
 * Direct state by purpose (ADR 0006): a member's inbox Notification as the
 * inbox sink leaves it, naming the Ministries its data names and the people in
 * `named`; unread unless `readAt` is given.
 */
export async function buildNotification({
  db,
  ...seed
}: BuildNotificationInput): Promise<SeededNotification> {
  const [seeded] = await buildNotifications({ db, notifications: [seed] });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Notification of ${seed.userId} in ${seed.churchId}`,
  });
}

/** One Notification of a set, without the writer they share. */
export type NotificationSeed = Omit<BuildNotificationInput, 'db'>;

export interface BuildNotificationsInput {
  db: SeedWriter;
  notifications: readonly NotificationSeed[];
}

/** Inbox Notifications in one statement, returned in the order given. */
export async function buildNotifications({
  db,
  notifications,
}: BuildNotificationsInput): Promise<SeededNotification[]> {
  if (notifications.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(notification)
      .values(
        notifications.map((seed) => ({
          id: seed.id,
          userId: seed.userId,
          churchId: seed.churchId,
          kind: seed.payload.kind,
          data: seed.payload.data,
          ministryIds: notificationMinistryIds({ payload: seed.payload }),
          namedPeople: resolveNamedPeople({
            declared: notificationNamedFields,
            kind: seed.payload.kind,
            named: seed.named,
          }),
          sourceOutboxId: seed.sourceOutboxId ?? randomUUID(),
          createdAt: toDate({ instant: seed.createdAt }),
          readAt:
            seed.readAt === undefined
              ? undefined
              : toDate({ instant: seed.readAt }),
        })),
      )
      .returning(),
    expected: notifications.length,
    description: 'Notifications',
  });
}
