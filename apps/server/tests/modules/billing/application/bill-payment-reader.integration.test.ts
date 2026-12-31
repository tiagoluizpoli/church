import { randomUUID } from 'node:crypto';
import { charge, providerCleanUp } from '@church/db';
import { now, parseCalendarDay, toDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  ANOMALY_TAG,
  BILL_TAG,
  BillPaymentAnomalyError,
  CHARGE_TAG,
} from '@/modules/billing/domain/errors/bill-payment-anomaly-error';
import { BILL_MONTH_TAG } from '@/modules/billing/domain/errors/bill-price-missing-error';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  APRIL,
  APRIL_TOTAL,
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  captureErrorReports,
  testErrorReporter,
} from '@/tests/test-support/error-report-capture';
import {
  billStateOf,
  chargesOf,
  historyOf,
} from '@/tests/test-support/payments';

const {
  fake,
  steerable,
  app,
  at,
  tick,
  anomalies,
  chargedApril,
  deliver,
  reporter,
} = chargesHarness();

/**
 * Another Pagar agora charges the Bill meanwhile: the provider's charge, and
 * our payable row of it. A reference of its own, so the fake answers a new
 * charge to the request under test too.
 */
async function anotherRequestCharges(
  input: Parameters<typeof fake.createCharge>[0],
): Promise<string> {
  const { chargeId } = await fake.createCharge({
    ...input,
    reference: randomUUID(),
  });
  await db.insert(charge).values({
    billId: input.reference,
    provider: 'fake',
    reference: chargeId,
    kind: 'ordinary',
    state: 'payable',
    createdAt: toDate({ instant: now() }),
    stateReadAt: toDate({ instant: now() }),
  });
  return chargeId;
}

describe('one payable charge per Bill', () => {
  /** 2027-04-10 + 365 days, through 29/02/2028: the boleto's last day is 2028-04-09. */
  const EXPIRED = '2028-04-10 09:00';
  const pay = (billId: string) =>
    app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: `/billing/bills/${billId}/payment`,
    });

  it('answers the payable charge’s instructions with the Bill’s total (getBillPayment)', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-08 10:00');

    const response = await pay(billId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      billId,
      provider: 'fake',
      totalCentavos: APRIL_TOTAL,
      pix: {
        copyPaste: `FAKE-PIX-${chargeId}`,
        qrImagePngBase64: expect.any(String),
      },
      // 2027-04-10 + 365 days, through 29/02/2028.
      boleto: {
        line: `FAKE-BOLETO-${chargeId}`,
        pdfUrl: expect.stringMatching(/^data:application\/pdf;base64,/),
        validUntil: '2028-04-09',
      },
      cardPageUrl: `https://payments.fake.invalid/charges/${chargeId}`,
    });
    expect(await chargesOf(billId)).toHaveLength(1);
  });

  it('gives the receipt of a paid Bill only, and says so in the Bill (getBillReceipt)', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    const receipt = () =>
      app().call({
        as: OWNER,
        church: CHURCH,
        method: 'GET',
        path: `/billing/bills/${billId}/receipt`,
      });
    const canOpenReceipt = async () => {
      const read = await app().call({
        as: OWNER,
        church: CHURCH,
        method: 'GET',
        path: '/billing',
      });
      return read.json().currentBill.canOpenReceipt;
    };
    const early = await receipt();
    expect(early.statusCode).toBe(409);
    expect(early.json()).toMatchObject({ error: 'BILL_RECEIPT_NOT_AVAILABLE' });
    expect(await canOpenReceipt()).toBe(false);
    await deliver((await fake.confirm({ chargeId })).eventId);
    await tick('2027-04-05 10:02');

    const response = await receipt();

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.json()).toEqual({
      billId,
      receiptUrl: (await fake.getCharge({ chargeId }))?.receiptUrl,
    });
    expect(await canOpenReceipt()).toBe(true);
  });

  it('refuses a paid Bill as BILL_NOT_PAYABLE', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    await tick('2027-04-05 10:02');

    const response = await pay(billId);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('BILL_NOT_PAYABLE');
  });

  it('cancels the expired charge, confirmed, before creating one due today', async () => {
    const { billId, chargeId } = await chargedApril();
    const calls: string[] = [];
    steerable.steer('cancelCharge', async (input) => {
      calls.push(`cancel ${input.chargeId}`);
      return await fake.cancelCharge(input);
    });
    steerable.steer('createCharge', async (input) => {
      calls.push('create');
      return await fake.createCharge(input);
    });
    at(EXPIRED);

    const response = await pay(billId);

    expect(response.statusCode).toBe(200);
    const [old, renewed] = await chargesOf(billId);
    expect(old).toEqual({ reference: chargeId, state: 'cancelled' });
    expect(renewed?.state).toBe('payable');
    expect(calls).toEqual([`cancel ${chargeId}`, 'create']);
    expect((await fake.getCharge({ chargeId }))?.state).toEqual({
      status: 'cancelled',
    });
    expect(
      await fake.getCharge({ chargeId: renewed?.reference ?? '' }),
    ).toMatchObject({ amountCents: APRIL_TOTAL, dueDay: '2028-04-10' });
    expect(response.json().boleto.validUntil).toBe('2029-04-10');
  });

  it('creates nothing new while the cancel isn’t confirmed', async () => {
    const { billId, chargeId } = await chargedApril();
    steerable.steer('cancelCharge', async () => {
      throw new Error('The provider is down.');
    });
    at(EXPIRED);

    expect((await pay(billId)).statusCode).toBe(500);

    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'payable' },
    ]);
  });

  it('creates nothing on "already paid", and the Bill becomes paid', async () => {
    const { billId, chargeId } = await chargedApril();
    let created = 0;
    steerable.steer('createCharge', async (input) => {
      created += 1;
      return await fake.createCharge(input);
    });
    // The payer's Pix lands in the instant before the cancel.
    steerable.steer('cancelCharge', async (input) => {
      await fake.confirm(input);
      return await fake.cancelCharge(input);
    });
    at(EXPIRED);

    const response = await pay(billId);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('BILL_NOT_PAYABLE');
    expect(created).toBe(0);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'paid' },
    ]);
    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2028-04-10',
    });
  });

  it('records a Bill paid twice and reports it, the Bill staying paid', async () => {
    const { billId, chargeId: first } = await chargedApril();
    at(EXPIRED);
    expect((await pay(billId)).statusCode).toBe(200);
    const [, renewed] = await chargesOf(billId);
    const second = renewed?.reference ?? '';
    at('2028-04-11 10:00');
    await deliver((await fake.confirm({ chargeId: second })).eventId);
    await tick('2028-04-11 10:02');
    expect(await billStateOf(billId)).toMatchObject({ status: 'paid' });

    // The cancelled charge's Pix QR was paid anyway: the provider says so.
    const read = await fake.getCharge({ chargeId: first });
    steerable.steer('getCharge', async ({ chargeId }) =>
      chargeId === first && read
        ? {
            ...read,
            state: {
              status: 'paid',
              paidOn: parseCalendarDay({ value: '2028-04-11' }),
            },
          }
        : await fake.getCharge({ chargeId }),
    );
    const [cancelledEvent] = (
      await fake.listEvents({ chargeId: first })
    ).filter(({ type }) => type === 'cancelled');
    await deliver(cancelledEvent?.eventId ?? '');
    await tick('2028-04-11 10:04');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2028-04-11',
    });
    expect(
      (await historyOf(billId)).map(({ reference, kind, amountCentavos }) => ({
        reference,
        kind,
        amountCentavos,
      })),
    ).toEqual([
      { reference: second, kind: 'paid', amountCentavos: APRIL_TOTAL },
      { reference: first, kind: 'paid-twice', amountCentavos: APRIL_TOTAL },
    ]);
    expect(
      anomalies().map(({ anomaly, billId: id, chargeReference }) => ({
        anomaly,
        id,
        chargeReference,
      })),
    ).toEqual([{ anomaly: 'paid-twice', id: billId, chargeReference: first }]);

    // What the Platform Operator gets: the same report, after the scrubber.
    const captured = captureErrorReports();
    for (const report of reporter.reports) {
      if (report.error instanceof BillPaymentAnomalyError) {
        testErrorReporter.report(report);
      }
    }
    const [event] = await captured.settle();
    expect(event?.tags).toMatchObject({
      [BILL_TAG]: billId,
      [CHARGE_TAG]: first,
      [BILL_MONTH_TAG]: APRIL,
      [ANOMALY_TAG]: 'paid-twice',
    });
  });

  describe('Pagar agora twice on an expired charge', () => {
    it('answers the charge another request stored after the cancel, creating none', async () => {
      const { billId, chargeId: first } = await chargedApril();
      const read = await fake.getCharge({ chargeId: first });
      if (!read) throw new Error('April’s charge is not at the fake');
      let theirs = '';
      let created = 0;
      // The other request cancelled April's charge too, kept it cancelled
      // first, then charged the Bill.
      steerable.steer('cancelCharge', async (input) => {
        const cancelled = await fake.cancelCharge(input);
        await db
          .update(charge)
          .set({ state: 'cancelled', cancelledAt: toDate({ instant: now() }) })
          .where(eq(charge.reference, input.chargeId));
        theirs = await anotherRequestCharges({
          customer: read.customer,
          reference: billId,
          amountCents: APRIL_TOTAL,
          dueDay: parseCalendarDay({ value: '2028-04-10' }),
        });
        return cancelled;
      });
      steerable.steer('createCharge', async (input) => {
        created += 1;
        return await fake.createCharge(input);
      });
      at(EXPIRED);

      const response = await pay(billId);

      expect(response.statusCode).toBe(200);
      expect(response.json().pix.copyPaste).toBe(`FAKE-PIX-${theirs}`);
      expect(created).toBe(0);
      expect(await chargesOf(billId)).toEqual([
        { reference: first, state: 'cancelled' },
        { reference: theirs, state: 'payable' },
      ]);
    });

    it('keeps the charge another request stored first, and cancels its own after the commit', async () => {
      const { billId, chargeId: first } = await chargedApril();
      let theirs = '';
      let ours = '';
      steerable.steer('createCharge', async (input) => {
        theirs = await anotherRequestCharges(input);
        const created = await fake.createCharge(input);
        ours = created.chargeId;
        return created;
      });
      at(EXPIRED);

      const response = await pay(billId);

      expect(response.statusCode).toBe(200);
      expect(response.json().pix.copyPaste).toBe(`FAKE-PIX-${theirs}`);
      expect(await chargesOf(billId)).toEqual([
        { reference: first, state: 'cancelled' },
        { reference: theirs, state: 'payable' },
      ]);
      expect(ours).not.toBe(theirs);
      expect((await fake.getCharge({ chargeId: ours }))?.state).toEqual({
        status: 'cancelled',
      });
      expect(await db.select().from(providerCleanUp)).toEqual([]);
    });

    it('leaves its own charge queued for cancelling when the cancel fails, and the job cancels it', async () => {
      const { billId, chargeId: first } = await chargedApril();
      let theirs = '';
      let ours = '';
      steerable.steer('createCharge', async (input) => {
        theirs = await anotherRequestCharges(input);
        const created = await fake.createCharge(input);
        ours = created.chargeId;
        return created;
      });
      steerable.steer('cancelCharge', async (input) => {
        if (input.chargeId === ours) throw new Error('The provider is down.');
        return await fake.cancelCharge(input);
      });
      at(EXPIRED);

      const response = await pay(billId);

      expect(response.statusCode).toBe(200);
      expect(response.json().pix.copyPaste).toBe(`FAKE-PIX-${theirs}`);
      expect((await fake.getCharge({ chargeId: ours }))?.state).toEqual({
        status: 'payable',
      });
      expect(
        await db
          .select({
            kind: providerCleanUp.kind,
            reference: providerCleanUp.reference,
          })
          .from(providerCleanUp),
      ).toEqual([{ kind: 'cancel-charge', reference: ours }]);

      steerable.release('cancelCharge');
      // The tick charges later months too: through the provider itself.
      steerable.release('createCharge');
      await tick('2028-04-10 09:02');

      expect((await fake.getCharge({ chargeId: ours }))?.state).toEqual({
        status: 'cancelled',
      });
      expect(await db.select().from(providerCleanUp)).toEqual([]);
      expect(await chargesOf(billId)).toEqual([
        { reference: first, state: 'cancelled' },
        { reference: theirs, state: 'payable' },
      ]);
    });
  });
});
