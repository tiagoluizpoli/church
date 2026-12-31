import { debtReminder } from '@church/db';
import {
  addCalendarDays,
  compareCalendarDays,
  parseCalendarDay,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  lockedSince,
  lockHarness,
  OFF,
  schedulingState,
} from '@/tests/test-support/billing-lock';
import { billedMonthsOf, billFor } from '@/tests/test-support/bills';
import { CHURCH, OWNER, SLUG } from '@/tests/test-support/charges-harness';
import {
  courtesyCommands,
  operator,
  queued,
} from '@/tests/test-support/courtesy';

// Table B of spec #1554, with a Bill owed: a Courtesy changes no Bill and no
// step of the Grace Period; it only leaves the months it is in force at the
// start of without a Bill. The Grace Period is 15 days (lockHarness).

const { at, tick, ticks, withFinance, chargedApril, chargedBillOf } =
  lockHarness();
const { grant } = courtesyCommands(SLUG);
const day = (value: string) => parseCalendarDay({ value });

beforeEach(async () => {
  await operator('setup-identity', '--environment', 'staging');
});

/** The days the Owner got each overdue notice, from `first` to `last` at 09:00. */
async function overdueDays(first: string, last: string) {
  const days: Record<string, string> = {};
  const seen = new Set<string>();
  for (
    let current = day(first);
    compareCalendarDays({ left: current, right: day(last) }) <= 0;
    current = addCalendarDays({ day: current, days: 1 })
  ) {
    await tick(`${current} 09:00`);
    for (const { to, data } of await queued('bill_overdue')) {
      const stage = String(data.stage);
      if (to === OWNER && !seen.has(stage)) {
        seen.add(stage);
        days[stage] = String(current);
      }
    }
  }
  return days;
}

const debtReminderMonths = async () =>
  (
    await db
      .select({ month: debtReminder.month })
      .from(debtReminder)
      // list-order: one Church, by month
      .where(eq(debtReminder.churchId, CHURCH))
      .orderBy(debtReminder.month)
  ).map(({ month }) => month.toISOString().slice(0, 10));

describe('a Courtesy granted with a Bill owed (spec #1554, table B)', () => {
  it('mid-month, April unpaid: notices and Lock as without one, no Bill and no debt reminder on 01/05, the reminder on 01/06', async () => {
    await chargedApril();
    await withFinance();
    at('2027-04-15 10:00');
    await grant('2027-06-30');

    expect(await overdueDays('2027-04-11', '2027-04-24')).toMatchObject({
      reminder: '2027-04-17',
      last: '2027-04-22',
    });
    await tick('2027-04-25 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-04-25 00:00'));

    await ticks('2027-05-01 00:00', '2027-05-01 09:00', '2027-05-01 18:00');
    expect(await billFor(CHURCH, day('2027-05-01'))).toBeUndefined();
    expect(await billedMonthsOf(CHURCH)).toContainEqual({
      month: '2027-05-01',
      hasBill: false,
    });
    expect(await schedulingState()).toEqual(OFF);
    expect(await debtReminderMonths()).toEqual([]);
    expect(await billFor(CHURCH, day('2027-04-01'))).toMatchObject({
      status: 'unpaid',
      totalCentavos: 9900,
    });

    await ticks('2027-06-01 00:00', '2027-06-01 09:00');
    expect(await debtReminderMonths()).toEqual(['2027-06-01']);
  });

  it('during the Lock: March locked 25/03, granted 29/03, off on 01/04, the debt reminder on Sat 01/05', async () => {
    await chargedBillOf({
      month: '2027-03-01',
      payerSavedAt: '2027-02-20 10:00',
    });
    await withFinance();
    await ticks('2027-03-14 09:00', '2027-03-17 09:00', '2027-03-22 09:00');
    await tick('2027-03-25 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-03-25 00:00'));
    at('2027-03-29 10:00');
    await grant('2027-06-30');

    await ticks('2027-04-01 00:00', '2027-04-01 09:00', '2027-04-01 18:00');
    expect(await billFor(CHURCH, day('2027-04-01'))).toBeUndefined();
    expect(await schedulingState()).toEqual(OFF);
    expect(await debtReminderMonths()).toEqual([]);

    await ticks('2027-05-01 00:00', '2027-05-01 09:00');
    expect(await debtReminderMonths()).toEqual(['2027-05-01']);
    expect(await billFor(CHURCH, day('2027-03-01'))).toMatchObject({
      status: 'unpaid',
    });
  });
});
