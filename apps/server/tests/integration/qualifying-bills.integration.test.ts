import { bill } from '@church/db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { billQualifiesForInvoice } from '@/modules/billing/infrastructure/repositories/invoice-conditions';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  billStateOf,
  buildPayments,
  historyOf,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import { INVOICES_FROM } from '@/tests/test-support/qualifying-bill-cases';

// Invoices are open from Mon 01/03/2027. Each Bill is Escala's R$ 99,00, paid
// at the provider and learnt by the app's own jobs, so what is asked here is
// the row a payment really leaves.

const MARCH = '2027-03-01';

const {
  fake,
  steerable,
  reporter,
  app,
  at,
  tick,
  buildPaying,
  billIdOf,
  chargedBillOf,
  deliver,
} = chargesHarness();

const chargedMarch = () =>
  chargedBillOf({ month: MARCH, payerSavedAt: '2027-02-20 10:00' });

const reconcile = async (wallClock: string) => {
  at(wallClock);
  const job = buildPayments({
    provider: steerable.provider,
    errorReporter: reporter,
  }).jobs.find(({ name }) => name === 'billing.reconcile-payments');
  await job?.run();
};

const qualifies = async (billId: string) => {
  // list-order: a lookup by primary key
  const [row] = await db
    .select({
      qualifies: billQualifiesForInvoice({ opensOn: INVOICES_FROM }),
    })
    .from(bill)
    .where(eq(bill.id, billId));
  return row?.qualifies;
};

describe('which paid Bills qualify for a Service Invoice', () => {
  it('one paid Fri 05/03', async () => {
    const { billId, chargeId } = await chargedMarch();
    expect(await qualifies(billId)).toBe(false);
    at('2027-03-05 09:00');
    const { eventId } = await fake.confirm({ chargeId });
    await deliver(eventId);
    await tick('2027-03-05 09:02');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-03-05',
    });
    expect(await qualifies(billId)).toBe(true);
  });

  it('not one paid Sun 28/02 and learnt Mon 01/03', async () => {
    const { billId, chargeId } = await chargedBillOf({
      month: '2027-02-01',
      payerSavedAt: '2027-01-20 10:00',
    });
    at('2027-02-28 20:00');
    const { eventId } = await fake.confirm({ chargeId });
    at('2027-03-01 08:00');
    await deliver(eventId);
    await tick('2027-03-01 08:02');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-02-28',
      paidLearntAt: '2027-03-01T11:02:00.000Z',
    });
    expect(await qualifies(billId)).toBe(false);
  });

  it('one paid late, by hand in the provider, with no webhook', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-24 10:00');
    await fake.confirm({ chargeId });
    await reconcile('2027-03-25 03:00');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-03-24',
    });
    expect(await qualifies(billId)).toBe(true);
  });

  it('one paid through a charge that reconciliation adopted', async () => {
    await buildPaying();
    at('2027-02-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    let chargeId = '';
    steerable.steer('createCharge', async (input) => {
      ({ chargeId } = await fake.createCharge(input));
      throw new Error('The answer was lost.');
    });
    await tick('2027-03-01 00:05');
    await tick('2027-03-01 00:07');
    steerable.release('createCharge');
    const billId = await billIdOf(MARCH);
    at('2027-03-05 10:00');
    await fake.confirm({ chargeId });
    await reconcile('2027-03-06 03:00');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-03-05',
    });
    expect(await qualifies(billId)).toBe(true);
  });

  it('not one paid after its Waiver', async () => {
    const { billId, chargeId } = await chargedMarch();
    // The Waiver, as `operator waive` leaves the Bill.
    await db
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(eq(bill.id, billId));
    at('2027-03-05 09:00');
    const { eventId } = await fake.confirm({ chargeId });
    await deliver(eventId);
    await tick('2027-03-05 09:02');

    expect(await historyOf(billId)).toMatchObject([{ kind: 'paid' }]);
    expect(await billStateOf(billId)).toMatchObject({ status: 'forgiven' });
    expect(await qualifies(billId)).toBe(false);
  });

  it('not one refunded whole, which keeps its paid day', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-05 09:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    await tick('2027-03-05 09:02');
    at('2027-03-08 09:00');
    await deliver((await fake.refund({ chargeId })).eventId);
    await tick('2027-03-08 09:02');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'unpaid',
      paidOn: '2027-03-05',
    });
    expect(await qualifies(billId)).toBe(false);
  });
});
