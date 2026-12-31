import { charge, churchModule, runtimeConfiguration } from '@church/db';
import {
  type Instant,
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import { buildBillChurch, saoPaulo } from '@/tests/test-support/bills';
import {
  insertDueBill,
  insertGraceTimeline,
  insertLastNoticeBell,
} from '@/tests/test-support/overdue-bills';
import { countStatementsOf } from '@/tests/test-support/statement-count';

const GRACE_PERIOD_CODE = 'billing_grace_period_days';
const CHURCH = 'c7777777-1552-4777-8777-777777777777';
const OTHER = 'c8888888-1552-4888-8888-888888888888';
const OWNER = 'overdue-owner';
const standing = buildBillingStanding();
const logged: string[] = [];
const logError = (message: string) => logged.push(message);

const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const hasOverdue = (instant: Instant, churchId = CHURCH) =>
  standing.hasOverdueBill({ churchId: ChurchId.from(churchId), at: instant });
const standingNow = () =>
  standing.getStanding({ churchId: ChurchId.from(CHURCH), logError });
const setGracePeriod = (value: unknown) =>
  db
    .insert(runtimeConfiguration)
    .values({ code: GRACE_PERIOD_CODE, value })
    .onConflictDoUpdate({ target: runtimeConfiguration.code, set: { value } });

/** January's Bill, due Sun 10/01, with no payer: its Grace Period starts on the due day. */
const januaryBill = () =>
  insertDueBill({ churchId: CHURCH, month: '2027-01-01', dueOn: '2027-01-10' });

beforeEach(async () => {
  await truncateAll();
  logged.length = 0;
  await setGracePeriod(15);
  await buildBillChurch({
    id: CHURCH,
    slug: 'overdue',
    trialStartDay: parseCalendarDay({ value: '2026-11-01' }),
  });
});

afterEach(() => {
  resetClock();
});

describe('the overdue rule, read from the database', () => {
  it('is not overdue on the last clearing day, Wed 13/01 23:59, and is from Thu 14/01 00:00', async () => {
    await januaryBill();

    expect(await hasOverdue(saoPaulo('2027-01-13 23:59'))).toBe(false);
    expect(await hasOverdue(saoPaulo('2027-01-14 00:00'))).toBe(true);
  });

  it("counts the Church's own days: 00:30 in São Paulo is still 13/01 in Manaus", async () => {
    await buildBillChurch({
      id: OTHER,
      slug: 'manaus',
      trialStartDay: parseCalendarDay({ value: '2026-11-01' }),
      timezone: 'America/Manaus',
    });
    await insertDueBill({
      churchId: OTHER,
      month: '2027-01-01',
      dueOn: '2027-01-10',
    });

    expect(await hasOverdue(saoPaulo('2027-01-14 00:30'), OTHER)).toBe(false);
    expect(await hasOverdue(saoPaulo('2027-01-14 01:00'), OTHER)).toBe(true);
  });

  it("answers no Church's Bill but its own", async () => {
    await buildBillChurch({
      id: OTHER,
      slug: 'other',
      trialStartDay: parseCalendarDay({ value: '2026-11-01' }),
    });
    await insertDueBill({
      churchId: OTHER,
      month: '2027-01-01',
      dueOn: '2027-01-10',
    });

    expect(await hasOverdue(saoPaulo('2027-02-01 10:00'))).toBe(false);
  });

  it('starts from the first charge when we could not charge earlier: charged Sat 16/01, overdue Thu 21/01', async () => {
    await insertDueBill({
      churchId: CHURCH,
      month: '2027-01-01',
      dueOn: '2027-01-10',
      chargedAt: saoPaulo('2027-01-16 10:00'),
    });

    expect(await hasOverdue(saoPaulo('2027-01-20 23:59'))).toBe(false);
    at('2027-01-21 08:00');
    expect((await standingNow()).overdueBills).toEqual([
      expect.objectContaining({
        dueOn: '2027-01-10',
        daysLate: 5,
        firstNoticeOn: '2027-01-21',
        reminderOn: '2027-01-23',
        lastNoticeOn: '2027-01-28',
        lockOn: '2027-01-31',
      }),
    ]);
  });

  it('keeps counting from the due day a payer given after it: still overdue, the same Lock day', async () => {
    await insertDueBill({
      churchId: CHURCH,
      month: '2027-01-01',
      dueOn: '2027-01-10',
      payerAttachedAt: saoPaulo('2027-01-16 09:00'),
      chargedAt: saoPaulo('2027-01-16 10:00'),
    });
    at('2027-01-16 11:00');

    expect((await standingNow()).overdueBills).toEqual([
      expect.objectContaining({
        daysLate: 6,
        firstNoticeOn: '2027-01-14',
        lockOn: '2027-01-25',
      }),
    ]);
  });

  it('counts from the due day a payer given after it that has no charge yet', async () => {
    const billId = await insertDueBill({
      churchId: CHURCH,
      month: '2027-01-01',
      dueOn: '2027-01-10',
      payerAttachedAt: saoPaulo('2027-01-11 00:00'),
      chargedAt: saoPaulo('2027-01-11 00:05'),
    });
    await db.delete(charge).where(eq(charge.billId, billId));

    expect(await hasOverdue(saoPaulo('2027-01-14 00:00'))).toBe(true);
  });

  it('moves the start for a payer given by the end of its due day but charged after it', async () => {
    await insertDueBill({
      churchId: CHURCH,
      month: '2027-01-01',
      dueOn: '2027-01-10',
      payerAttachedAt: saoPaulo('2027-01-10 23:59'),
      chargedAt: saoPaulo('2027-01-16 10:00'),
    });

    expect(await hasOverdue(saoPaulo('2027-01-20 23:59'))).toBe(false);
    expect(await hasOverdue(saoPaulo('2027-01-21 00:00'))).toBe(true);
  });

  it('never makes a payer still without a charge overdue', async () => {
    await insertDueBill({
      churchId: CHURCH,
      month: '2027-01-01',
      dueOn: '2027-01-10',
      chargedAt: saoPaulo('2027-01-01 00:05'),
    });
    await db.delete(charge);

    expect(await hasOverdue(saoPaulo('2027-03-01 10:00'))).toBe(false);
  });

  it.each([
    'paid',
    'forgiven',
    'nothing-to-pay',
  ] as const)('never makes a %s Bill overdue', async (status) => {
    await insertDueBill({
      churchId: CHURCH,
      month: '2027-01-01',
      dueOn: '2027-01-10',
      status,
    });

    expect(await hasOverdue(saoPaulo('2027-06-01 10:00'))).toBe(false);
  });
});

describe('getBillingStanding', () => {
  it('answers nothing overdue in one statement, reading no setting', async () => {
    await januaryBill();
    at('2027-01-13 23:59');

    const { result, statements } = await countStatementsOf({
      work: standingNow,
    });

    expect(result).toEqual({
      overdueBills: [],
      nothingToLock: false,
      lockedModulesOffOn: null,
    });
    expect(statements).toBe(1);
    expect(logged).toEqual([]);
  });

  it('lists the overdue Bill with its dates, due Sun 10/01: 14/01, 17/01, 22/01, Lock 25/01', async () => {
    const billId = await januaryBill();
    at('2027-01-14 00:00');

    expect(await standingNow()).toEqual({
      overdueBills: [
        {
          billId,
          month: '2027-01-01',
          amountCentavos: 9900,
          dueOn: '2027-01-10',
          daysLate: 4,
          hasPayer: false,
          firstNoticeOn: '2027-01-14',
          reminderOn: '2027-01-17',
          lastNoticeOn: '2027-01-22',
          lockOn: '2027-01-25',
        },
      ],
      nothingToLock: false,
      lockedModulesOffOn: '2027-02-01',
    });
    expect(logged).toEqual([]);
  });

  it('lists the oldest due day first', async () => {
    await insertDueBill({
      churchId: CHURCH,
      month: '2027-02-01',
      dueOn: '2027-02-10',
    });
    await januaryBill();
    at('2027-02-20 10:00');

    expect(
      (await standingNow()).overdueBills.map(({ dueOn }) => dueOn),
    ).toEqual(['2027-01-10', '2027-02-10']);
  });

  it('reads a Grace Period of 20: last notice 27/01, Lock 30/01', async () => {
    await setGracePeriod(20);
    await januaryBill();
    at('2027-01-14 00:00');

    expect((await standingNow()).overdueBills).toEqual([
      expect.objectContaining({
        lastNoticeOn: '2027-01-27',
        lockOn: '2027-01-30',
      }),
    ]);
    expect(logged).toEqual([]);
  });

  it.each([
    [7],
    ['x'],
  ])('uses 15 for an invalid Grace Period (%o), logging one error without the value', async (value) => {
    await setGracePeriod(value);
    await januaryBill();
    at('2027-01-14 00:00');

    expect((await standingNow()).overdueBills).toEqual([
      expect.objectContaining({ lockOn: '2027-01-25' }),
    ]);
    expect(logged).toEqual([
      '[Billing] billing_grace_period_days is not a whole number of days from 15 to 60; using 15',
    ]);
  });

  it('uses 15 for a missing Grace Period, logging one error', async () => {
    await januaryBill();
    await db
      .delete(runtimeConfiguration)
      .where(eq(runtimeConfiguration.code, GRACE_PERIOD_CODE));
    at('2027-01-14 00:00');

    expect((await standingNow()).overdueBills).toEqual([
      expect.objectContaining({ lockOn: '2027-01-25' }),
    ]);
    expect(logged).toHaveLength(1);
  });

  it.each([
    {
      what: 'keeps the Lock day the last notice was queued with, once it arrived',
      arrivedLockOn: '2027-01-26',
      expected: { lastNoticeOn: '2027-01-23', lockOn: '2027-01-26' },
    },
    {
      what: 'shows the day the bell names when it arrived a day late (#1918)',
      arrivedLockOn: '2027-01-27',
      expected: { lastNoticeOn: '2027-01-24', lockOn: '2027-01-27' },
    },
    {
      what: 'moves the Lock day on while the last notice is still queued (#1918)',
      arrivedLockOn: null,
      expected: { lastNoticeOn: '2027-01-24', lockOn: '2027-01-27' },
    },
  ])('$what', async ({ arrivedLockOn, expected }) => {
    const billId = await januaryBill();
    await insertGraceTimeline({
      billId,
      startsOn: '2027-01-10',
      lastNoticeSentAt: parseInstant({ value: '2027-01-23T12:00:00.000Z' }),
      namedLockOn: '2027-01-26',
    });
    if (arrivedLockOn) {
      await insertLastNoticeBell({
        billId,
        churchId: CHURCH,
        userId: OWNER,
        lockOn: arrivedLockOn,
      });
    }
    at('2027-01-24 10:00');

    expect((await standingNow()).overdueBills).toEqual([
      expect.objectContaining(expected),
    ]);
  });

  it('ignores a timeline written for an earlier start, before a reopen', async () => {
    const billId = await insertDueBill({
      churchId: CHURCH,
      month: '2027-02-01',
      dueOn: '2027-02-10',
      chargedAt: saoPaulo('2027-02-01 00:05'),
      reopenedAt: saoPaulo('2027-03-05 14:00'),
    });
    await insertGraceTimeline({
      billId,
      startsOn: '2027-02-10',
      lastNoticeSentAt: parseInstant({ value: '2027-02-22T12:00:00.000Z' }),
      namedLockOn: '2027-02-25',
    });
    at('2027-03-05 14:01');

    expect((await standingNow()).overdueBills).toEqual([
      expect.objectContaining({
        lastNoticeOn: '2027-03-17',
        lockOn: '2027-03-20',
      }),
    ]);
  });

  it('says nothing would lock when no paid Module is on', async () => {
    await januaryBill();
    await db
      .update(churchModule)
      .set({ isOn: false })
      .where(eq(churchModule.churchId, CHURCH));
    at('2027-01-14 00:00');

    const { overdueBills, nothingToLock } = await standingNow();
    expect(overdueBills).toHaveLength(1);
    expect(nothingToLock).toBe(true);
  });
});
