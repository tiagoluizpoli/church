import { bill } from '@church/db';
import { type CalendarDay, toDateColumn } from '@lunalabs/time';
import { testDb } from '@/tests/integration/repositories/setup';
import type { QualifyingBillCase } from '@/tests/test-support/qualifying-bill-cases';

export interface InsertBillInput
  extends Pick<
    QualifyingBillCase,
    'status' | 'forgivenReason' | 'totalCentavos' | 'paidOn'
  > {
  churchId: string;
  /** The month's 1st. */
  month: CalendarDay;
}

/** A Bill in a given state, written straight to the table. */
export async function insertBill({
  churchId,
  month,
  status,
  forgivenReason,
  totalCentavos,
  paidOn,
}: InsertBillInput): Promise<string> {
  const firstDay = toDateColumn({ day: month });
  const [row] = await testDb
    .insert(bill)
    .values({
      churchId,
      month: firstDay,
      issuedAt: firstDay,
      dueOn: firstDay,
      memberCount: 200,
      memberRange: 2,
      memberRangeFrom: 151,
      memberRangeUpTo: 500,
      totalCentavos,
      churchName: 'Igreja Inventada',
      status,
      forgivenReason,
      paidOn: paidOn && toDateColumn({ day: paidOn }),
    })
    .returning({ id: bill.id });
  if (!row) throw new Error('The Bill was not written.');
  return row.id;
}
