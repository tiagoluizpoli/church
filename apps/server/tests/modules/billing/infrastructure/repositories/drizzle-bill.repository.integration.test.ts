import {
  bill,
  billedMonth,
  billLine,
  organization,
  paymentHistory,
} from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  buildBillChurch,
  buildIssueBillsJob,
  buildPrices,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';

const day = (value: string) => parseCalendarDay({ value });

const CHURCH = 'b4444444-4444-4444-8444-444444444444';

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
});

afterEach(() => {
  resetClock();
});

describe('a Church deleted whole (Q24)', () => {
  it('keeps its Bills, their lines and payment history with no Church, and drops its Billed months', async () => {
    await buildBillChurch({
      id: CHURCH,
      slug: 'bills-outlive',
      trialStartDay: day('2026-01-01'),
    });
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-03-01'),
      count: 212,
    });
    setTestClock({ instant: saoPaulo('2027-04-01 00:00') });
    await buildIssueBillsJob().run();
    const [issued] = await db
      .select()
      .from(bill)
      .where(eq(bill.churchId, CHURCH));
    if (!issued) throw new Error('April’s Bill was not issued');
    await db.insert(paymentHistory).values({
      billId: issued.id,
      kind: 'paid',
      amountCentavos: 9900,
      happenedOn: new Date('2027-04-08T00:00:00.000Z'),
      learntAt: new Date('2027-04-08T12:00:00.000Z'),
    });

    await db.delete(organization).where(eq(organization.id, CHURCH));

    const [kept] = await db.select().from(bill).where(eq(bill.id, issued.id));
    expect(kept).toMatchObject({
      churchId: null,
      totalCentavos: 9900,
      churchName: issued.churchName,
    });
    expect(
      await db.select().from(billLine).where(eq(billLine.billId, issued.id)),
    ).toHaveLength(1);
    expect(
      await db
        .select({ kind: paymentHistory.kind })
        .from(paymentHistory)
        .where(eq(paymentHistory.billId, issued.id)),
    ).toEqual([{ kind: 'paid' }]);
    expect(
      await db
        .select()
        .from(billedMonth)
        .where(eq(billedMonth.churchId, CHURCH)),
    ).toEqual([]);
  });
});
