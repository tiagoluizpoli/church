import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { notification } from '@church/db';
import { parseInstant } from '@lunalabs/time';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { notificationMinistryIds } from '@/domain/notification-kinds';
import { buildChurch } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildNotification } from '@/seeds/builders/notification';
import {
  legacyEventCancelledCase,
  type NotificationKindCase,
  notificationKindCases,
} from '@/tests/domain/notification-kind-cases';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';

// The backfill of each stored row's Ministry ids (spec #1425), run as shipped.
const MIGRATION = readFileSync(
  fileURLToPath(
    new URL(
      '../../../../../packages/db/src/migrations/0089_notification_ministry_ids.sql',
      import.meta.url,
    ),
  ),
  'utf8',
);
const BACKFILL = MIGRATION.split('--> statement-breakpoint').filter(
  (statement) => statement.includes('UPDATE "notification"'),
);

const CHURCH = 'a2222222-2222-4222-8222-222222222222';
const MEMBER = 'member';

/** Every stored kind, plus an Event cancelled queued before Shifts named a Ministry. */
const CASES: [string, NotificationKindCase][] = [
  ...Object.entries(notificationKindCases),
  ['legacy event_cancelled', legacyEventCancelledCase],
];

/** Stores each case as a row from before the column existed: no Ministry ids yet. */
async function storeRowsBeforeTheColumn(): Promise<Map<string, string>> {
  await buildChurch({
    db: testDb,
    id: CHURCH,
    name: 'Backfill',
    slug: 'backfill',
    timezone: 'UTC',
  });
  await buildUser({
    db: testDb,
    id: MEMBER,
    name: 'Member',
    email: 'member@backfill.test',
  });
  const labelById = new Map<string, string>();
  for (const [index, [label, { payload }]] of CASES.entries()) {
    const row = await buildNotification({
      db: testDb,
      userId: MEMBER,
      churchId: CHURCH,
      createdAt: parseInstant({
        value: `2026-12-01T10:${String(index).padStart(2, '0')}:00.000Z`,
      }),
      payload,
    });
    labelById.set(row.id, label);
  }
  await testDb.execute(
    sql`UPDATE ${notification} SET ministry_ids = '{}'::uuid[]`,
  );
  return labelById;
}

async function backfill() {
  for (const statement of BACKFILL) await testDb.execute(sql.raw(statement));
}

async function storedMinistryIds(labelById: Map<string, string>) {
  const rows = await testDb
    .select({ id: notification.id, ministryIds: notification.ministryIds })
    .from(notification)
    .orderBy(asc(notification.createdAt), asc(notification.id));
  return Object.fromEntries(
    rows.map(({ id, ministryIds }) => [labelById.get(id), ministryIds]),
  );
}

beforeEach(async () => {
  await truncateAll();
});

describe('migration 0089: each stored Notification names its Ministries', () => {
  it('backfills every kind with the Ministry ids its data names, as the inbox fills new rows', async () => {
    const labelById = await storeRowsBeforeTheColumn();
    expect(BACKFILL).toHaveLength(1);

    await backfill();

    const stored = await storedMinistryIds(labelById);
    expect(stored).toEqual(
      Object.fromEntries(
        CASES.map(([label, { ministryIds }]) => [label, ministryIds]),
      ),
    );
    for (const [label, { payload }] of CASES) {
      expect(stored[label]).toEqual(notificationMinistryIds({ payload }));
    }
  });

  it('gives the same answer when run again', async () => {
    const labelById = await storeRowsBeforeTheColumn();
    await backfill();
    const first = await storedMinistryIds(labelById);

    await backfill();

    expect(await storedMinistryIds(labelById)).toEqual(first);
  });
});
