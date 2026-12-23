import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  APRIL_TOTAL,
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  billStateOf,
  chargesOf,
  historyOf,
} from '@/tests/test-support/payments';

const { fake, steerable, app, at, tick, anomalies, chargedApril, deliver } =
  chargesHarness();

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
      totalCentavos: APRIL_TOTAL,
      pix: {
        copyPaste: `FAKE-PIX-${chargeId}`,
        qrImagePngBase64: expect.any(String),
      },
      // 2027-04-10 + 365 days, through 29/02/2028.
      boleto: {
        line: `FAKE-BOLETO-${chargeId}`,
        pdfUrl: null,
        validUntil: '2028-04-09',
      },
      cardPageUrl: null,
    });
    expect(await chargesOf(billId)).toHaveLength(1);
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
  });
});
