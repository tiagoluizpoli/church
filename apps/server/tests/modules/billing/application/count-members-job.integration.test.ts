import { appConfig } from '@church/app-config';
import { member, memberCount } from '@church/db';
import {
  addMilliseconds,
  type Instant,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CountMembersJob,
  MEMBER_COUNT_BATCH_SIZE,
} from '@/modules/billing/application/count-members-job';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { buildChurch } from '@/seeds/builders/church';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  buildPerson,
  CHURCH,
  HOUR_MS,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';

/** 09:00 on 10/03 in São Paulo. */
const START = parseInstant({ value: '2027-03-10T12:00:00.000Z' });
const LATER = addMilliseconds({ instant: START, milliseconds: 6 * HOUR_MS });
const MARCH = new Date('2027-03-01T00:00:00.000Z');
const APRIL = new Date('2027-04-01T00:00:00.000Z');

const job = new CountMembersJob({
  memberCountRepository: new DrizzleMemberCountRepository({ db }),
  policy: appConfig.billing,
});

const runAt = async (instant: Instant) => {
  setTestClock({ instant });
  await job.run();
};

/** A `member` row created at `at`: its creation is what makes a Church due. */
async function join(key: string, at: Instant, church = CHURCH) {
  await buildPerson({ key, church });
  await db
    .update(member)
    .set({ createdAt: toDate({ instant: at }) })
    .where(eq(member.userId, key));
}

const countsOf = (churchId = CHURCH) =>
  db
    .select({
      month: memberCount.month,
      highestCount: memberCount.highestCount,
      countedAt: memberCount.countedAt,
    })
    .from(memberCount)
    .where(eq(memberCount.churchId, churchId))
    .orderBy(asc(memberCount.month));

const counted = (month: Date, highestCount: number, at: Instant) => ({
  month,
  highestCount,
  countedAt: toDate({ instant: at }),
});

const BEFORE = addMilliseconds({ instant: START, milliseconds: -HOUR_MS });

beforeEach(async () => {
  await truncateAll();
  // São Paulo, three members; the other Church keeps the default UTC, one member.
  await buildChurch({
    db,
    id: CHURCH,
    name: 'Count A',
    slug: 'count-a',
    timezone: 'America/Sao_Paulo',
  });
  await buildChurch({
    db,
    id: OTHER_CHURCH,
    name: 'Count B',
    slug: 'count-b',
    timezone: 'UTC',
  });
  await join('olga', BEFORE);
  await join('ada', BEFORE);
  await join('pat', BEFORE);
  await join('bea', BEFORE, OTHER_CHURCH);
});

afterEach(() => {
  resetClock();
});

describe('billing.count-members', () => {
  it('runs every 6 hours', () => {
    expect(job.name).toBe('billing.count-members');
    expect(job.intervalMs).toBe(6 * HOUR_MS);
  });

  it('counts every Church on the first run of a month, even one with no new member', async () => {
    const FEBRUARY = new Date('2027-02-01T00:00:00.000Z');
    // Counted on 28/02, after every member joined.
    const LAST_COUNT = parseInstant({ value: '2027-02-28T12:00:00.000Z' });
    const lastMonth = { month: FEBRUARY, highestCount: 9 };
    await db.insert(memberCount).values([
      {
        churchId: CHURCH,
        countedAt: toDate({ instant: LAST_COUNT }),
        ...lastMonth,
      },
      {
        churchId: OTHER_CHURCH,
        countedAt: toDate({ instant: LAST_COUNT }),
        ...lastMonth,
      },
    ]);
    await db
      .update(member)
      .set({ createdAt: new Date('2027-02-01T12:00:00.000Z') });

    await runAt(START);

    const february = counted(FEBRUARY, 9, LAST_COUNT);
    expect(await countsOf()).toEqual([february, counted(MARCH, 3, START)]);
    expect(await countsOf(OTHER_CHURCH)).toEqual([
      february,
      counted(MARCH, 1, START),
    ]);
  });

  it('counts the Churches past the first batch too', async () => {
    const extra = Array.from(
      { length: MEMBER_COUNT_BATCH_SIZE },
      (_, index) =>
        `9${String(index).padStart(7, '0')}-0000-4000-8000-000000000000`,
    );
    for (const [index, id] of extra.entries()) {
      await buildChurch({
        db,
        id,
        name: `Extra ${index}`,
        slug: `extra-${index}`,
        timezone: 'UTC',
      });
    }

    await runAt(START);

    const rows = await db.select().from(memberCount);
    expect(rows).toHaveLength(MEMBER_COUNT_BATCH_SIZE + 2);
  });

  it('later in the month, counts only a Church with a member created after its last count', async () => {
    await runAt(START);
    await join(
      'abe',
      addMilliseconds({ instant: START, milliseconds: HOUR_MS }),
    );

    await runAt(LATER);

    expect(await countsOf()).toEqual([counted(MARCH, 4, LATER)]);
    expect(await countsOf(OTHER_CHURCH)).toEqual([counted(MARCH, 1, START)]);
  });

  it('never lowers the highest when members leave', async () => {
    await runAt(START);
    await db.delete(member).where(eq(member.userId, 'ada'));
    await db.delete(member).where(eq(member.userId, 'pat'));
    await join(
      'abe',
      addMilliseconds({ instant: START, milliseconds: HOUR_MS }),
    );

    await runAt(LATER);

    expect(await countsOf()).toEqual([counted(MARCH, 3, LATER)]);
  });

  it('changes nothing when no Church is due', async () => {
    await runAt(START);
    const before = await db.select().from(memberCount);

    await runAt(LATER);
    await runAt(LATER);

    expect(await db.select().from(memberCount)).toEqual(before);
  });

  it('starts a new month at 00:00 on the 1st in the Church’s time zone', async () => {
    const MARCH_END = parseInstant({ value: '2027-03-31T12:00:00.000Z' });
    await runAt(MARCH_END);

    // 22:00 on 31/03 in São Paulo; already 01/04 in UTC.
    const UTC_APRIL = parseInstant({ value: '2027-04-01T01:00:00.000Z' });
    await runAt(UTC_APRIL);

    expect(await countsOf()).toEqual([counted(MARCH, 3, MARCH_END)]);
    expect(await countsOf(OTHER_CHURCH)).toEqual([
      counted(MARCH, 1, MARCH_END),
      counted(APRIL, 1, UTC_APRIL),
    ]);

    // 00:00 on 01/04 in São Paulo.
    const SAO_PAULO_APRIL = parseInstant({ value: '2027-04-01T03:00:00.000Z' });
    await runAt(SAO_PAULO_APRIL);

    expect(await countsOf()).toEqual([
      counted(MARCH, 3, MARCH_END),
      counted(APRIL, 3, SAO_PAULO_APRIL),
    ]);
  });
});
