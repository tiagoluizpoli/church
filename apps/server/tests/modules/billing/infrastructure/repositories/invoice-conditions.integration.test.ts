import { bill } from '@church/db';
import { addCalendarMonths, parseCalendarDay } from '@lunalabs/time';
import { asc } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { billQualifiesForInvoice } from '@/modules/billing/infrastructure/repositories/invoice-conditions';
import { buildChurch } from '@/seeds/builders/church';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { insertBill } from '@/tests/test-support/invoice-bills';
import {
  INVOICES_FROM,
  QUALIFYING_BILL_CASES,
} from '@/tests/test-support/qualifying-bill-cases';

const CHURCH = 'c1954000-0000-4000-8000-000000000002';
const FIRST_MONTH = parseCalendarDay({ value: '2026-01-01' });

it('answers every case as the rule does, in a where and as a column', async () => {
  await truncateAll();
  await buildChurch({
    db: testDb,
    id: CHURCH,
    name: 'Igreja Inventada',
    slug: 'igreja-inventada',
    timezone: 'America/Sao_Paulo',
  });
  const expected = [];
  for (const [index, billCase] of QUALIFYING_BILL_CASES.entries()) {
    const month = addCalendarMonths({ day: FIRST_MONTH, months: index });
    const id = await insertBill({ churchId: CHURCH, month, ...billCase });
    expected.push({ id, qualifies: billCase.qualifies });
  }
  const qualifies = billQualifiesForInvoice({ opensOn: INVOICES_FROM });

  const answered = await testDb
    .select({ id: bill.id, qualifies })
    .from(bill)
    .orderBy(asc(bill.month));
  expect(answered).toEqual(expected);

  const found = await testDb
    .select({ id: bill.id })
    .from(bill)
    .where(qualifies)
    .orderBy(asc(bill.month));
  expect(found).toEqual(
    expected.filter((row) => row.qualifies).map(({ id }) => ({ id })),
  );
});
