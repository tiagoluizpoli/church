import { bill, fakeProviderInvoice, serviceInvoice } from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildFakeInvoiceProvider } from '@/main/di/billing-provider';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { setUpOperator } from '@/tests/test-support/bill-waiver';
import {
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import { SteerableInvoiceProvider } from '@/tests/test-support/invoice-jobs';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import {
  INVOICE_REASON,
  invoiceOperator,
} from '@/tests/test-support/operator-invoices';
import {
  pauseCall,
  releasePausedCalls,
  waitForLockWaiter,
} from '@/tests/test-support/paused-calls';
import {
  billStateOf,
  buildPayments,
  chargesOf,
  historyOf,
  saveBillingProfile,
} from '@/tests/test-support/payments';

// The app's own jobs, from the payment to the invoice. March 2027's Bill is
// Escala's R$ 99,00 = 9900 centavos.

const invoices = new SteerableInvoiceProvider(
  buildFakeInvoiceProvider({ database: db }),
);
const {
  fake,
  steerable,
  reporter,
  app,
  at,
  tick,
  jobReports,
  buildPaying,
  billIdOf,
  chargedBillOf,
  deliver,
} = chargesHarness({ invoiceProvider: invoices.provider });

const chargedMarch = () =>
  chargedBillOf({ month: '2027-03-01', payerSavedAt: '2027-02-20 10:00' });

async function pay(chargeId: string, wallClock: string) {
  at(wallClock);
  await deliver((await fake.confirm({ chargeId })).eventId);
}

const reconcile = async (wallClock: string) => {
  at(wallClock);
  const job = buildPayments({
    provider: steerable.provider,
    errorReporter: reporter,
  }).jobs.find(({ name }) => name === 'billing.reconcile-payments');
  await job?.run();
};

const issued = () =>
  db
    .select({
      reference: fakeProviderInvoice.reference,
      amountCents: fakeProviderInvoice.amountCents,
    })
    .from(fakeProviderInvoice)
    .orderBy(asc(fakeProviderInvoice.createdAt), asc(fakeProviderInvoice.id));

/** The Bill has one row, and the provider that one invoice, of R$ 99,00. */
async function expectOneInvoice(billId: string) {
  const rows = await db
    .select()
    .from(serviceInvoice)
    .where(eq(serviceInvoice.billId, billId));
  expect(rows).toHaveLength(1);
  expect(await issued()).toEqual([
    { reference: `church-nfse-${rows[0]?.id}`, amountCents: 9900 },
  ]);
}

beforeEach(async () => {
  invoices.reset();
  await storeInvoiceSettings({
    opensOn: '2027-03-01',
    taxValues: MADE_UP_TAX_VALUES,
  });
});

describe('one invoice for a Bill, however it was paid', () => {
  it('twice', async () => {
    const { billId, chargeId: first } = await chargedMarch();
    // The first charge is cancelled at the provider, and the Bill charged anew.
    at('2027-03-04 09:00');
    await fake.cancelCharge({ chargeId: first });
    const [cancelled] = (await fake.listEvents({ chargeId: first })).filter(
      ({ type }) => type === 'cancelled',
    );
    await deliver(cancelled?.eventId ?? '');
    await tick('2027-03-04 09:02');
    await tick('2027-03-04 09:04');
    const second = (await chargesOf(billId)).find(
      ({ reference }) => reference !== first,
    );
    await pay(second?.reference ?? '', '2027-03-05 09:00');
    await tick('2027-03-05 09:02');
    // The first one's boleto was paid too, and clears a day later. The fake
    // holds one live charge per Bill, so the provider's answer is given here.
    const read = await fake.getCharge({ chargeId: first });
    steerable.steer('getCharge', async ({ chargeId }) =>
      chargeId === first && read
        ? {
            ...read,
            state: {
              status: 'paid',
              paidOn: parseCalendarDay({ value: '2027-03-06' }),
            },
          }
        : await fake.getCharge({ chargeId }),
    );
    at('2027-03-06 09:00');
    await deliver(cancelled?.eventId ?? '');
    await tick('2027-03-06 09:02');
    await tick('2027-03-06 09:13');

    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual([
      'paid',
      'paid-twice',
    ]);
    await expectOneInvoice(billId);
  });

  it('by hand in the provider, with no webhook', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-24 10:00');
    await fake.confirm({ chargeId });
    await reconcile('2027-03-25 03:00');
    await tick('2027-03-25 03:02');
    await tick('2027-03-25 03:13');
    await expectOneInvoice(billId);
  });

  it('through a charge that reconciliation adopted', async () => {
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
    at('2027-03-05 10:00');
    await fake.confirm({ chargeId });
    await reconcile('2027-03-06 03:00');
    await tick('2027-03-06 03:02');
    await tick('2027-03-06 03:13');
    await expectOneInvoice(await billIdOf('2027-03-01'));
  });

  it('none when paid after its Waiver', async () => {
    const { billId, chargeId } = await chargedMarch();
    await db
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(eq(bill.id, billId));
    await pay(chargeId, '2027-03-05 09:00');
    await tick('2027-03-05 09:02');
    await tick('2027-03-05 09:13');
    expect(await historyOf(billId)).toMatchObject([{ kind: 'paid' }]);
    expect(await issued()).toEqual([]);
  });

  it('refunded, and the invoice reported once', async () => {
    const { billId, chargeId } = await chargedMarch();
    await pay(chargeId, '2027-03-05 09:00');
    await tick('2027-03-05 09:02');
    const [invoice] = await db.select().from(fakeProviderInvoice);
    await buildFakeInvoiceProvider({ database: db }).authorise({
      invoiceId: invoice?.id ?? '',
    });
    await tick('2027-03-05 09:13');
    at('2027-03-08 09:00');
    await deliver((await fake.refund({ chargeId })).eventId);
    await tick('2027-03-08 09:02');
    await tick('2027-03-08 09:13');
    expect(await billStateOf(billId)).toMatchObject({ status: 'unpaid' });
    await expectOneInvoice(billId);
    expect(
      reporter.reports.filter(
        ({ fingerprint }) => fingerprint?.[1] === 'valid-on-unpaid-bill',
      ),
    ).toHaveLength(1);
  });
});

describe('paid again while its invoice is being cancelled', () => {
  afterEach(() => {
    releasePausedCalls();
  });

  it('gets one new invoice when the payment waited for the request to be written', async () => {
    const invoiceFake = buildFakeInvoiceProvider({ database: db });
    const { billId, chargeId } = await chargedMarch();
    await pay(chargeId, '2027-03-05 09:00');
    await tick('2027-03-05 09:02');
    const [first] = await db.select().from(fakeProviderInvoice);
    const invoiceId = first?.id ?? '';
    await invoiceFake.authorise({ invoiceId });
    await tick('2027-03-05 09:13');
    at('2027-03-08 09:00');
    await deliver((await fake.refund({ chargeId })).eventId);
    await tick('2027-03-08 09:02');
    await tick('2027-03-08 09:04');
    const again = (await chargesOf(billId)).find(
      ({ reference }) => reference !== chargeId,
    );
    await pay(again?.reference ?? '', '2027-03-09 10:00');

    const payments = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    }).jobs.find(({ name }) => name === 'billing.process-payment-events');
    await setUpOperator();
    // cancel-invoice holds the Bill's lock, its request not written yet.
    const locked = pauseCall(
      DrizzleServiceInvoiceRepository.prototype,
      'findBillInvoice',
    );
    const written = pauseCall(
      DrizzleOperatorActionRepository.prototype,
      'record',
    );
    const cancelling = invoiceOperator({
      argv: [
        'cancel-invoice',
        '--bill',
        billId,
        '--reason',
        INVOICE_REASON,
        '--confirm',
      ],
    });
    await locked.paused;
    // The payment starts at 10:00 and waits for the lock.
    const paying = payments?.run();
    await waitForLockWaiter();
    at('2027-03-09 10:01');
    locked.release();
    await written.paused;
    at('2027-03-09 10:02');
    written.release();
    expect((await cancelling).error).toBeNull();
    await paying;
    const requestedAt = (await db.select().from(serviceInvoice)).map(
      ({ cancelRequestedAt }) => cancelRequestedAt?.toISOString(),
    );
    expect(requestedAt).toEqual(['2027-03-09T13:01:00.000Z']);
    expect(await billStateOf(billId)).toMatchObject({ status: 'paid' });

    await invoiceFake.finishCancellation({ invoiceId });
    // The daily check sees the cancellation; the issuing runs make the new one.
    await tick('2027-03-10 10:10');
    await tick('2027-03-10 10:21');
    await tick('2027-03-10 10:32');
    const states = await db
      .select({ state: serviceInvoice.state })
      .from(serviceInvoice)
      .where(eq(serviceInvoice.billId, billId))
      .orderBy(asc(serviceInvoice.createdAt), asc(serviceInvoice.id));
    expect(states).toEqual([{ state: 'cancelled' }, { state: 'sent' }]);
    expect(await issued()).toHaveLength(2);
  });
});

describe('the provider unreachable', () => {
  it('refuses no row, and reports the fifth failure in a row', async () => {
    const { billId, chargeId } = await chargedMarch();
    const lost = () => Promise.reject(new TypeError('fetch failed'));
    invoices.steer('issue', lost);
    await pay(chargeId, '2027-03-05 09:00');
    // Timed work's own waits: 2, 4, 8 and 10 minutes.
    for (const time of ['09:02', '09:04', '09:08', '09:16']) {
      await tick(`2027-03-05 ${time}`);
    }
    expect(jobReports('billing.issue-invoices')).toEqual([]);
    await tick('2027-03-05 09:26');
    expect(jobReports('billing.issue-invoices')).toHaveLength(1);
    expect(await db.select().from(serviceInvoice)).toMatchObject([
      { billId, state: 'waiting' },
    ]);

    invoices.release('issue');
    await tick('2027-03-05 09:37');
    await expectOneInvoice(billId);
  });
});
