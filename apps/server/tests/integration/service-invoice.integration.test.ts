import { bill, serviceInvoice } from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildChurch } from '@/seeds/builders/church';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { insertBill } from '@/tests/test-support/invoice-bills';

const CHURCH = 'c1954000-0000-4000-8000-000000000001';
const MARCH = parseCalendarDay({ value: '2027-03-01' });
const APRIL = parseCalendarDay({ value: '2027-04-01' });
const AT = new Date('2027-03-05T12:00:00.000Z');

type NewInvoice = typeof serviceInvoice.$inferInsert;
type State = NewInvoice['state'];

let billId: string;
let nextProviderId = 0;

/** A row in `state`, with what the provider gave for the states that need it. */
const row = (state: State, over: Partial<NewInvoice> = {}): NewInvoice => {
  nextProviderId += 1;
  return {
    billId,
    provider: 'fake',
    state,
    origin: 'job',
    createdAt: AT,
    ...(state === 'waiting'
      ? {}
      : { sentAt: AT, providerInvoiceId: `invoice-${nextProviderId}` }),
    ...over,
  };
};

const insert = (value: NewInvoice) =>
  testDb.insert(serviceInvoice).values(value);

const paidBill = (month: typeof MARCH) =>
  insertBill({
    churchId: CHURCH,
    month,
    status: 'paid',
    totalCentavos: 9900,
    paidOn: parseCalendarDay({ value: '2027-03-05' }),
  });

beforeEach(async () => {
  await truncateAll();
  await buildChurch({
    db: testDb,
    id: CHURCH,
    name: 'Igreja Inventada',
    slug: 'igreja-inventada',
    timezone: 'America/Sao_Paulo',
  });
  billId = await paidBill(MARCH);
});

describe('service_invoice: one live row per Bill', () => {
  const LIVE: State[] = ['waiting', 'sent', 'authorised'];

  it.each(
    LIVE.flatMap((first) => LIVE.map((second) => [first, second])),
  )('refuses a second live row: %s, then %s', async (first, second) => {
    await insert(row(first as State));
    await expect(insert(row(second as State))).rejects.toMatchObject({
      cause: {
        code: '23505',
        constraint: 'service_invoice_one_live_per_bill_idx',
      },
    });
    expect(await testDb.select().from(serviceInvoice)).toHaveLength(1);
  });

  it.each([
    'refused',
    'cancelled',
  ] as const)('allows a new row beside %s ones', async (final) => {
    await insert(row(final));
    await insert(row(final));
    await insert(row('waiting'));
    expect(await testDb.select().from(serviceInvoice)).toHaveLength(3);
  });

  it('refuses to bring an old row back to life beside a live one', async () => {
    const [old] = await insert(row('refused')).returning();
    await insert(row('waiting'));
    await expect(
      testDb
        .update(serviceInvoice)
        .set({ state: 'authorised' })
        .where(eq(serviceInvoice.id, old?.id ?? '')),
    ).rejects.toMatchObject({
      cause: { constraint: 'service_invoice_one_live_per_bill_idx' },
    });
  });

  it('allows a live row for another Bill', async () => {
    await insert(row('waiting'));
    await insert(row('waiting', { billId: await paidBill(APRIL) }));
    expect(await testDb.select().from(serviceInvoice)).toHaveLength(2);
  });
});

describe('service_invoice: what a row must hold', () => {
  it.each([
    ['sent', { sentAt: null }],
    ['sent', { providerInvoiceId: null }],
    ['authorised', { sentAt: null }],
    ['authorised', { providerInvoiceId: null }],
  ] as const)('refuses %s with %o', async (state, over) => {
    await expect(insert(row(state, over))).rejects.toMatchObject({
      cause: { constraint: 'service_invoice_sent_check' },
    });
  });

  it('takes one refused at once, with no invoice at the provider', async () => {
    await insert(row('refused', { sentAt: null, providerInvoiceId: null }));
    expect(await testDb.select().from(serviceInvoice)).toHaveLength(1);
  });

  it("refuses the provider's invoice in two rows", async () => {
    await insert(row('cancelled', { providerInvoiceId: 'same' }));
    await expect(
      insert(row('sent', { providerInvoiceId: 'same' })),
    ).rejects.toMatchObject({
      cause: { constraint: 'service_invoice_provider_invoice_unique' },
    });
  });
});

it('starts a Bill with no "Payment confirmed" waiting', async () => {
  const [stored] = await testDb.select().from(bill);
  expect(stored?.paymentConfirmedWaitsSince).toBeNull();
});
