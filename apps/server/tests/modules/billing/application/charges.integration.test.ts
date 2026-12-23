import { bill } from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { BillPaymentAnomalyError } from '@/modules/billing/domain/errors/bill-payment-anomaly-error';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { RecordingErrorReporter } from '@/tests/test-support/bill-issuer';
import {
  buildBillChurch,
  buildPrices,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import {
  billStateOf,
  buildPayments,
  buildTestFake,
  chargesOf,
  historyOf,
  PAYER_DOCUMENT_DIGITS,
  PAYER_PROFILE,
  SteerableProvider,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

// Every amount is worked by hand: April 2027 is a whole month of Volunteer
// Scheduling at 151–500's R$ 99, so its Bill is 99 × 100 = 9900 centavos.

const CHURCH = 'c4444444-1789-4444-8444-444444444444';
const SLUG = 'charges-a';
const OWNER = `${SLUG}-owner`;
const APRIL = '2027-04-01';
const APRIL_TOTAL = 9900;

const fake = buildTestFake();
const steerable = new SteerableProvider(fake);
const reporter = new RecordingErrorReporter();
let server: UserHeaderApp;

const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const tick = (wallClock: string) => runTimedWorkAt(server, saoPaulo(wallClock));
const jobReports = (job: string) =>
  reporter.reports.filter(({ tags }) => tags?.timed_job === job);
const anomalies = () =>
  reporter.reports.flatMap(({ error }) =>
    error instanceof BillPaymentAnomalyError ? [error] : [],
  );

/** Trial over in January 2026, 212 members: paying R$ 99 for every month. */
async function buildPaying() {
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: '2026-01-01',
  });
  for (const month of ['2027-03-01', '2027-04-01', '2027-05-01'] as const) {
    await setHighestCount({ churchId: CHURCH, month, count: 212 });
  }
}

async function billIdOf(month: string): Promise<string> {
  // list-order: a lookup by the unique (church, month)
  const [row] = await db
    .select({ id: bill.id })
    .from(bill)
    .where(and(eq(bill.churchId, CHURCH), eq(bill.month, new Date(month))));
  if (!row) throw new Error(`No Bill of ${month}`);
  return row.id;
}

/** The payer attached in March, April's Bill issued on the 1st and charged. */
async function chargedApril(): Promise<{ billId: string; chargeId: string }> {
  await buildPaying();
  at('2027-03-20 10:00');
  await saveBillingProfile({ server, as: OWNER, church: CHURCH });
  await tick('2027-04-01 00:05');
  await tick('2027-04-01 00:07');
  const billId = await billIdOf(APRIL);
  const [stored] = await chargesOf(billId);
  if (!stored) throw new Error('April’s Bill was not charged');
  return { billId, chargeId: stored.reference };
}

/** The provider's webhook, as it delivers the event. */
const deliver = (eventId: string) =>
  server.app.inject({
    method: 'POST',
    url: '/webhooks/payments/asaas',
    payload: { eventId },
  });

beforeAll(async () => {
  server = await startUserHeaderApp({
    errorReporter: reporter,
    paymentProvider: steerable.provider,
  });
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  reporter.reports.length = 0;
  for (const method of ['createCharge', 'cancelCharge', 'getCharge'] as const) {
    steerable.release(method);
  }
});

afterEach(() => {
  resetClock();
  vi.restoreAllMocks();
});

describe('billing.create-charges', () => {
  it('charges an issued Bill with a payer once, due on our due day', async () => {
    const { billId, chargeId } = await chargedApril();

    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'payable' },
    ]);
    expect(await fake.getCharge({ chargeId })).toMatchObject({
      reference: billId,
      amountCents: APRIL_TOTAL,
      dueDay: '2027-04-10',
      state: { status: 'payable' },
    });
    await tick('2027-04-01 00:09');
    expect(await chargesOf(billId)).toHaveLength(1);
  });

  it('charges a late payer’s Bill due today, the later of today and the 10th (Q3)', async () => {
    await buildPaying();
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    const billId = await billIdOf(APRIL);
    expect(await chargesOf(billId)).toEqual([]);

    at('2027-04-20 09:00');
    await saveBillingProfile({ server, as: OWNER, church: CHURCH });
    await tick('2027-04-20 09:02');

    const [stored] = await chargesOf(billId);
    expect(stored?.state).toBe('payable');
    expect(
      await fake.getCharge({ chargeId: stored?.reference ?? '' }),
    ).toMatchObject({ amountCents: APRIL_TOTAL, dueDay: '2027-04-20' });
  });

  it('backs off while the provider is down, reports the 5th failure once, then charges', async () => {
    const logged: unknown[] = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => {
        logged.push(args);
      });
    }
    steerable.steer('createCharge', async () => {
      throw new Error('The provider is down.');
    });
    await buildPaying();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server, as: OWNER, church: CHURCH });
    await tick('2027-04-01 00:05');
    const billId = await billIdOf(APRIL);

    // The 1st to 4th failures of billing.create-charges, a minute's backoff apart.
    for (const wallClock of ['00:07', '00:09', '00:11', '00:13']) {
      await tick(`2027-04-01 ${wallClock}`);
    }
    expect(jobReports('billing.create-charges')).toEqual([]);
    await tick('2027-04-01 00:15');
    expect(jobReports('billing.create-charges')).toHaveLength(1);
    await tick('2027-04-01 00:17');
    expect(jobReports('billing.create-charges')).toHaveLength(1);
    expect(await chargesOf(billId)).toEqual([]);

    steerable.release('createCharge');
    await tick('2027-04-01 00:19');
    expect(await chargesOf(billId)).toHaveLength(1);

    // No log line or report holds the payer's CNPJ, in any form.
    const said = JSON.stringify([logged, server.logLines, reporter.reports]);
    expect(said).not.toContain(PAYER_DOCUMENT_DIGITS);
    expect(said).not.toContain(PAYER_PROFILE.document);
  });

  it('cancels a new charge of a Bill waived while the provider answered (#1554 rule 3)', async () => {
    await buildPaying();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server, as: OWNER, church: CHURCH });
    // The Platform Operator waives the Bill while its charge is being created.
    steerable.steer('createCharge', async (input) => {
      const created = await fake.createCharge(input);
      await db
        .update(bill)
        .set({ status: 'forgiven', forgivenReason: 'waived' })
        .where(eq(bill.id, input.reference));
      return created;
    });

    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    const billId = await billIdOf(APRIL);

    const [stored] = await chargesOf(billId);
    expect(stored?.state).toBe('cancelled');
    expect(
      (await fake.getCharge({ chargeId: stored?.reference ?? '' }))?.state,
    ).toEqual({ status: 'cancelled' });
    expect(await billStateOf(billId)).toMatchObject({ status: 'forgiven' });
  });
});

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

describe('billing.reconcile-payments', () => {
  const reconcile = async (wallClock: string) => {
    at(wallClock);
    const job = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    }).jobs.find(({ name }) => name === 'billing.reconcile-payments');
    await job?.run();
  };

  it('pays a Bill whose webhook was lost', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await fake.confirm({ chargeId });

    await reconcile('2027-04-06 03:00');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-05',
    });
  });

  it('finds a charge our side lost, by the Bill’s reference, and applies it', async () => {
    await buildPaying();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server, as: OWNER, church: CHURCH });
    steerable.steer('createCharge', async (input) => {
      await fake.createCharge(input);
      throw new Error('The answer was lost.');
    });
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    const billId = await billIdOf(APRIL);
    expect(await chargesOf(billId)).toEqual([]);
    steerable.release('createCharge');
    const lost = await fake.findChargeOfMonth({
      churchId: ChurchId.from(CHURCH),
      month: parseCalendarDay({ value: APRIL }),
    });
    at('2027-04-05 10:00');
    await fake.confirm({ chargeId: lost?.chargeId ?? '' });

    await reconcile('2027-04-06 03:00');

    expect(await chargesOf(billId)).toEqual([
      { reference: lost?.chargeId, state: 'paid' },
    ]);
    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-05',
    });
  });

  it('reopens a Bill whose refund webhook was lost, from the reversals of the last 180 days', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    await tick('2027-04-05 10:02');
    at('2027-06-01 10:00');
    await fake.refund({ chargeId });

    await reconcile('2027-06-02 03:00');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'unpaid',
      backToUnpaid: true,
    });
    expect((await historyOf(billId)).at(-1)).toMatchObject({
      kind: 'refunded',
      happenedOn: '2027-06-01',
    });
  });
});

describe('one payable charge per Bill', () => {
  /** 2027-04-10 + 365 days, through 29/02/2028: the boleto's last day is 2028-04-09. */
  const EXPIRED = '2028-04-10 09:00';
  const pay = (billId: string) =>
    server.call({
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
