import { type AppConfig, appConfig } from '@church/app-config';
import { bill } from '@church/db';
import { env } from '@church/env/server';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { buildServerConfig } from '@/main/di/server-config';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { BillPaymentAnomalyError } from '@/modules/billing/domain/errors/bill-payment-anomaly-error';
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
  buildTestFake,
  chargesOf,
  SteerableProvider,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

// Every amount is worked by hand: April 2027 is a whole month of Volunteer
// Scheduling at 151–500's R$ 99, so its Bill is 99 × 100 = 9900 centavos.

const day = (value: string) => parseCalendarDay({ value });

export const CHURCH = 'c4444444-1789-4444-8444-444444444444';
export const SLUG = 'charges-a';
export const OWNER = `${SLUG}-owner`;
export const APRIL = '2027-04-01';
export const APRIL_TOTAL = 9900;

export interface ChargedBillOfInput {
  /** `yyyy-MM-dd`, the 1st. */
  month: string;
  /** São Paulo's wall clock, `2027-03-20 10:00`, before the month. */
  payerSavedAt: string;
}

export interface ChargedBill {
  billId: string;
  chargeId: string;
}

export interface ChargesHarnessOptions {
  /** Billing's settings over the app's: Pix Automático on, for one. */
  billing?: Partial<AppConfig['billing']>;
  /** With one, the app's invoice jobs run too. */
  invoiceProvider?: InvoiceProvider;
}

/**
 * One paying Church on an app with the steerable fake provider, for the
 * charge, payment-event, reconciliation and getBillPayment suites. Call it at
 * a test file's top level: it registers the file's hooks.
 */
export function chargesHarness({
  billing = {},
  invoiceProvider,
}: ChargesHarnessOptions = {}) {
  const fake = buildTestFake();
  const steerable = new SteerableProvider(fake);
  const reporter = new RecordingErrorReporter();
  let started: UserHeaderApp | undefined;
  const app = (): UserHeaderApp => {
    if (!started) throw new Error('The app starts in beforeAll.');
    return started;
  };

  const at = (wallClock: string) =>
    setTestClock({ instant: saoPaulo(wallClock) });
  const tick = (wallClock: string) =>
    runTimedWorkAt(app(), saoPaulo(wallClock));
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
      trialStartDay: day('2026-01-01'),
    });
    for (const month of [
      day('2026-12-01'),
      day('2027-01-01'),
      day('2027-02-01'),
      day('2027-03-01'),
      day('2027-04-01'),
      day('2027-05-01'),
    ]) {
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

  /** The payer attached at `payerSavedAt`, `month`'s Bill issued on its 1st and charged. */
  async function chargedBillOf({
    month,
    payerSavedAt,
  }: ChargedBillOfInput): Promise<ChargedBill> {
    await buildPaying();
    at(payerSavedAt);
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await tick(`${month} 00:05`);
    await tick(`${month} 00:07`);
    const billId = await billIdOf(month);
    const [stored] = await chargesOf(billId);
    if (!stored) throw new Error(`The Bill of ${month} was not charged`);
    return { billId, chargeId: stored.reference };
  }

  /** The payer attached in March, April's Bill issued on the 1st and charged. */
  const chargedApril = () =>
    chargedBillOf({ month: APRIL, payerSavedAt: '2027-03-20 10:00' });

  /** The provider's webhook, as it delivers the event. */
  const deliver = (eventId: string) =>
    app().app.inject({
      method: 'POST',
      url: '/webhooks/payments/asaas',
      payload: { eventId },
    });

  beforeAll(async () => {
    started = await startUserHeaderApp({
      errorReporter: reporter,
      paymentProvider: steerable.provider,
      ...(invoiceProvider && { invoiceProvider }),
      config: buildServerConfig({
        config: { ...appConfig, billing: { ...appConfig.billing, ...billing } },
        undoWindowSeconds: env.UNDO_WINDOW_SECONDS,
      }),
    });
  });

  afterAll(async () => {
    await started?.app.close();
  });

  beforeEach(async () => {
    await truncateAll();
    await buildPrices();
    reporter.reports.length = 0;
    for (const method of [
      'createCharge',
      'cancelCharge',
      'getCharge',
      'findLiveCharge',
      'getPaymentInstructions',
      'requestRetry',
      'createAuthorization',
    ] as const) {
      steerable.release(method);
    }
  });

  afterEach(() => {
    resetClock();
    vi.restoreAllMocks();
  });

  return {
    fake,
    steerable,
    reporter,
    app,
    at,
    tick,
    jobReports,
    anomalies,
    buildPaying,
    billIdOf,
    chargedBillOf,
    chargedApril,
    deliver,
  };
}
