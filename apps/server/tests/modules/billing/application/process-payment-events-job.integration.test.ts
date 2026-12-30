import { bill } from '@church/db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  APRIL_TOTAL,
  chargesHarness,
} from '@/tests/test-support/charges-harness';
import {
  billStateOf,
  chargesOf,
  historyOf,
} from '@/tests/test-support/payments';

const { fake, at, tick, anomalies, chargedApril, deliver } = chargesHarness();

describe('billing.process-payment-events', () => {
  it('pays the Bill from a hint, keeping the day paid apart from when we learnt it', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    const { eventId } = await fake.confirm({ chargeId });
    expect((await deliver(eventId)).statusCode).toBe(200);
    expect(await billStateOf(billId)).toMatchObject({ status: 'unpaid' });

    await tick('2027-04-07 09:00');

    expect(await billStateOf(billId)).toEqual({
      status: 'paid',
      paidOn: '2027-04-05',
      paidWith: 'pix',
      paidLearntAt: '2027-04-07T12:00:00.000Z',
      backToUnpaid: false,
    });
    expect(await historyOf(billId)).toEqual([
      {
        reference: chargeId,
        kind: 'paid',
        amountCentavos: APRIL_TOTAL,
        happenedOn: '2027-04-05',
      },
    ]);
    // Applying the same state again changes nothing.
    await deliver(eventId);
    await tick('2027-04-07 09:02');
    expect(await historyOf(billId)).toHaveLength(1);
  });

  it('reopens a Bill refunded whole on the day the money returned, then charges it anew', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    await tick('2027-04-05 10:02');
    at('2027-04-12 15:00');
    await deliver((await fake.refund({ chargeId })).eventId);

    await tick('2027-04-13 08:00');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'unpaid',
      backToUnpaid: true,
    });
    expect((await historyOf(billId)).slice(1)).toEqual([
      {
        reference: chargeId,
        kind: 'refunded',
        amountCentavos: APRIL_TOTAL,
        happenedOn: '2027-04-12',
      },
    ]);
    await tick('2027-04-13 08:02');
    const [refunded, renewed] = await chargesOf(billId);
    expect(refunded).toEqual({ reference: chargeId, state: 'refunded' });
    expect(renewed?.state).toBe('payable');
    expect(
      await fake.getCharge({ chargeId: renewed?.reference ?? '' }),
    ).toMatchObject({ amountCents: APRIL_TOTAL, dueDay: '2027-04-13' });
  });

  it('records a partial refund without reopening the Bill', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    at('2027-04-08 10:00');
    // R$ 20,00 back of R$ 99,00: 2000 centavos.
    const { eventId } = await fake.refund({ chargeId, amountCents: 2000 });
    await deliver(eventId);

    await tick('2027-04-08 10:02');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-05',
    });
    expect(await historyOf(billId)).toEqual([
      {
        reference: chargeId,
        kind: 'paid',
        amountCentavos: APRIL_TOTAL,
        happenedOn: '2027-04-05',
      },
      {
        reference: chargeId,
        kind: 'partial-refund',
        amountCentavos: 2000,
        happenedOn: '2027-04-08',
      },
    ]);
  });

  it('keeps a Bill paid at a chargeback request and reopens it once the chargeback is lost', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    at('2027-04-20 10:00');
    await deliver((await fake.requestChargeback({ chargeId })).eventId);
    await tick('2027-04-20 10:02');

    expect(await billStateOf(billId)).toMatchObject({ status: 'paid' });
    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual([
      'paid',
      'chargeback-requested',
    ]);

    at('2027-05-03 10:00');
    await deliver((await fake.loseChargeback({ chargeId })).eventId);
    await tick('2027-05-03 10:02');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'unpaid',
      backToUnpaid: true,
    });
    expect((await historyOf(billId)).at(-1)).toEqual({
      reference: chargeId,
      kind: 'chargeback-lost',
      amountCentavos: APRIL_TOTAL,
      happenedOn: '2027-05-03',
    });
  });

  it('records a payment on a forgiven Bill and reports it, its status unchanged (#1554 rule 2)', async () => {
    const { billId, chargeId } = await chargedApril();
    await db
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(eq(bill.id, billId));
    at('2027-04-05 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);

    await tick('2027-04-05 10:02');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'forgiven',
      paidOn: null,
    });
    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual(['paid']);
    expect(
      anomalies().map(({ anomaly, billId: id }) => ({ anomaly, id })),
    ).toEqual([{ anomaly: 'forgiven-bill-payment', id: billId }]);
  });
});
