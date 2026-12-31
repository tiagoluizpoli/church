import { appConfig } from '@church/app-config';
import {
  bill,
  billingProfile,
  charge,
  church,
  outboxMessage,
} from '@church/db';
import { formatCentavos } from '@church/domain-rules/billing-wording';
import { m } from '@church/i18n/messages';
import { EmailSendError } from '@lunalabs/email';
import { parseCalendarDay } from '@lunalabs/time';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentInstructions } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { DrizzleBillNoticeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill-notice.repository';
import { DrizzleChargeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-charge.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { runTimedWorkAt, saoPaulo } from '@/tests/test-support/bills';
import {
  APRIL,
  APRIL_TOTAL,
  CHURCH,
  type ChargedBill,
  chargesHarness,
  OWNER,
  SLUG,
} from '@/tests/test-support/charges-harness';
import {
  connect,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import { buildPerson } from '@/tests/test-support/church-modules';
import {
  buildPayments,
  chargesOf,
  PAYER_PROFILE,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const {
  fake,
  steerable,
  reporter,
  app,
  at,
  tick,
  buildPaying,
  billIdOf,
  deliver,
} = chargesHarness();

const FINANCE = `${SLUG}-finance`;
const ADMIN = `${SLUG}-admin`;

/** The paying Church, with a Finance holder beside its Owner and Admin. */
async function buildPayingWithFinance() {
  await buildPaying();
  await buildPerson({ key: FINANCE, church: CHURCH, roles: ['finance'] });
}

/** As chargedApril, with the Finance holder there before April's Bill is issued. */
async function chargedAprilWithFinance(): Promise<ChargedBill> {
  await buildPayingWithFinance();
  at('2027-03-20 10:00');
  await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
  await tick('2027-04-01 00:05');
  await tick('2027-04-01 00:07');
  const billId = await billIdOf(APRIL);
  const [stored] = await chargesOf(billId);
  if (!stored) throw new Error('April’s Bill was not charged');
  return { billId, chargeId: stored.reference };
}

interface QueuedRow {
  /** `bill_issued → charges-a-owner`, or `billing.transactional bill-issued → address`. */
  to: string;
  data: Record<string, unknown>;
}

interface NotificationPayload {
  kind: string;
  to: { userId: string };
  data: Record<string, unknown>;
}

/** Every money notice queued so far, by kind and addressee, in a stable order. */
async function queued(): Promise<QueuedRow[]> {
  // list-order: sorted below by what each row says, not by when it was queued
  const rows = await db
    .select({ kind: outboxMessage.kind, payload: outboxMessage.payload })
    .from(outboxMessage);
  return rows
    .map(({ kind, payload }) => {
      if (kind === 'billing.transactional') {
        const { to, notice, ...data } = payload as Record<string, unknown>;
        return { to: `${kind} ${notice} → ${to}`, data };
      }
      const notification = payload as NotificationPayload;
      return {
        to: `${notification.kind} → ${notification.to.userId}`,
        data: notification.data,
      };
    })
    .toSorted((a, b) => a.to.localeCompare(b.to));
}

const addressees = async () => (await queued()).map(({ to }) => to);

/** In queued()'s order. */
const toOwnerAndFinance = (kind: string) =>
  [`${kind} → ${OWNER}`, `${kind} → ${FINANCE}`].toSorted();

const TRANSACTIONAL_BILL_ISSUED = `billing.transactional bill-issued → ${PAYER_PROFILE.email}`;

/** What stores "issued but not told yet": when each telling was queued. */
const toldMarks = (billId: string) =>
  // list-order: one Bill by primary key
  db
    .select({ toldAt: bill.issuedToldAt, emailedAt: bill.issuedEmailedAt })
    .from(bill)
    .where(eq(bill.id, billId));

const providerDown = () =>
  steerable.steer('createCharge', async () => {
    throw new Error('The provider is down.');
  });

/** The provider's page of a charge, as Asaas has one. */
const pageOf = (reference: string) => `https://pay.example.test/${reference}`;

/** The fake's own page of an ordinary charge. */
const fakePageOf = (reference: string) =>
  `https://payments.fake.invalid/charges/${reference}`;

/**
 * The provider answers each charge with its page; `beforeAnswer` runs first,
 * on each read, with the charge's reference.
 */
function steerPages(
  beforeAnswer: (reference: string) => Promise<void> = async () => {},
) {
  let instructions: PaymentInstructions | undefined;
  steerable.steer('getPaymentInstructions', async (input) => {
    instructions ??= await fake.getPaymentInstructions(input);
    await beforeAnswer(input.chargeId);
    return { ...instructions, cardPageUrl: pageOf(input.chargeId) };
  });
}

/** The Transactional Bill issued emails queued so far: the page each carries. */
const billIssuedPages = async () =>
  (await queued())
    .filter(({ to }) => to === TRANSACTIONAL_BILL_ISSUED)
    .map(({ data }) => data.paymentUrl);

describe('billing.notify-bills-issued', () => {
  it('queues Bill issued only once the charge exists, with the link, then the Transactional email', async () => {
    providerDown();
    await buildPayingWithFinance();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    const billId = await billIdOf(APRIL);
    expect(await chargesOf(billId)).toEqual([]);
    expect(await queued()).toEqual([]);

    steerable.release('createCharge');
    // The charging job backs off a few minutes after its failures.
    for (const wallClock of ['00:20', '00:40', '01:10']) {
      await tick(`2027-04-01 ${wallClock}`);
    }
    const [stored] = await chargesOf(billId);
    expect(await chargesOf(billId)).toHaveLength(1);
    await tick('2027-04-01 08:00');

    const notice = {
      billId,
      month: APRIL,
      amountCentavos: APRIL_TOTAL,
      dueOn: '2027-04-10',
      link: 'ready',
      churchLogoUrl: null,
      churchAccent: null,
    };
    // The bell opens Faturamento: only the Transactional email holds the page.
    expect(await queued()).toEqual(
      [
        ...toOwnerAndFinance('bill_issued').map((to) => ({
          to,
          data: notice,
        })),
        {
          to: TRANSACTIONAL_BILL_ISSUED,
          data: {
            ...notice,
            paymentUrl: fakePageOf(stored?.reference ?? ''),
            chargeReference: stored?.reference,
          },
        },
      ].toSorted((a, b) => a.to.localeCompare(b.to)),
    );
    expect(await addressees()).not.toContain(`bill_issued → ${ADMIN}`);

    // Once each: later runs queue nothing more.
    await tick('2027-04-01 08:02');
    expect(await queued()).toHaveLength(3);
  });

  it('tells the Owner and Finance with no Billing Profile, with the add-profile line', async () => {
    await buildPayingWithFinance();
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 08:00');

    expect(await queued()).toEqual(
      toOwnerAndFinance('bill_issued').map((to) => ({
        to,
        data: expect.objectContaining({ link: 'no-profile' }),
      })),
    );
  });

  it('tells without the link 6 hours after issue with no charge, and sends the Transactional email once the charge exists', async () => {
    providerDown();
    await buildPayingWithFinance();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    // The server was down at 00:05: issued at 05:00, still waiting a moment before 11:00.
    await tick('2027-04-01 05:00');
    await tick('2027-04-01 10:59');
    expect(await queued()).toEqual([]);

    await tick('2027-04-01 11:01');
    expect(await queued()).toEqual(
      toOwnerAndFinance('bill_issued').map((to) => ({
        to,
        data: expect.objectContaining({ link: 'later' }),
      })),
    );

    steerable.release('createCharge');
    for (const wallClock of ['12:10', '13:15', '14:20']) {
      await tick(`2027-04-01 ${wallClock}`);
    }
    expect(await chargesOf(await billIdOf(APRIL))).toHaveLength(1);
    expect(await addressees()).toEqual(
      [
        ...toOwnerAndFinance('bill_issued'),
        TRANSACTIONAL_BILL_ISSUED,
      ].toSorted(),
    );
  });

  it('skips the Transactional email when the billing email is a Finance member’s, in any case', async () => {
    await buildPayingWithFinance();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await db
      .update(billingProfile)
      .set({ email: `${FINANCE}@MODULES.test` })
      .where(eq(billingProfile.churchId, CHURCH));
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    await tick('2027-04-01 08:00');

    expect(await addressees()).toEqual(toOwnerAndFinance('bill_issued'));
    await tick('2027-04-01 08:09');
    expect(await addressees()).toEqual(toOwnerAndFinance('bill_issued'));
  });

  it('puts the payable charge’s provider page in the Transactional email', async () => {
    steerPages();
    const { chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');

    expect(await billIssuedPages()).toEqual([pageOf(chargeId)]);
  });

  it('keeps the Transactional email while the payable charge has no page, and sends it once it has one', async () => {
    steerable.steer('getPaymentInstructions', async (input) => ({
      ...(await fake.getPaymentInstructions(input)),
      cardPageUrl: null,
    }));
    const { chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');
    await tick('2027-04-01 08:20');

    // The Owner and Finance don't wait for it.
    expect(await addressees()).toEqual(toOwnerAndFinance('bill_issued'));

    steerPages();
    await tick('2027-04-01 08:40');
    expect(await billIssuedPages()).toEqual([pageOf(chargeId)]);
  });

  it('tells the Owner and Finance while the provider’s page can’t be read, and emails it once it can', async () => {
    steerable.steer('getPaymentInstructions', async () => {
      throw new Error('The provider is down.');
    });
    const { chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');

    expect(await queued()).toEqual(
      toOwnerAndFinance('bill_issued').map((to) => ({
        to,
        data: expect.objectContaining({ link: 'ready' }),
      })),
    );

    steerPages();
    // The job backs off a few minutes after its failures.
    for (const wallClock of ['08:20', '08:40', '09:10', '10:00']) {
      await tick(`2027-04-01 ${wallClock}`);
    }
    expect(await billIssuedPages()).toEqual([pageOf(chargeId)]);
    expect(await addressees()).toEqual(
      [
        ...toOwnerAndFinance('bill_issued'),
        TRANSACTIONAL_BILL_ISSUED,
      ].toSorted(),
    );
  });

  it('writes a line naming the Bill and its charge when the page can’t be read', async () => {
    // The provider's message echoes the payer: it must never reach the line.
    steerable.steer('getPaymentInstructions', async () => {
      throw new Error(`Refused for ${PAYER_PROFILE.legalName}.`);
    });
    const { billId, chargeId } = await chargedAprilWithFinance();
    at('2027-04-01 08:00');
    const lines: string[] = [];
    const job = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
      logError: (line) => lines.push(line),
    }).jobs.find(({ name }) => name === 'billing.notify-bills-issued');

    await expect(job?.run()).rejects.toThrow('Refused for');

    expect(
      lines.filter((line) => line.startsWith('[billing.notify-bills-issued]')),
    ).toEqual([
      `[billing.notify-bills-issued] charging failed bill=${billId} charge=${chargeId} error=Error`,
    ]);
    expect(JSON.stringify(lines)).not.toContain(PAYER_PROFILE.legalName);
  });

  it('sends the page of the charge payable when the email goes, not one replaced meanwhile', async () => {
    const references: string[] = [];
    // The first read races Pagar agora: the payable charge is another by the lock.
    steerPages(async (reference) => {
      references.push(reference);
      if (references.length > 1) return;
      await db
        .update(charge)
        .set({ reference: `${reference}-replaced` })
        .where(eq(charge.reference, reference));
    });
    const { chargeId } = await chargedAprilWithFinance();
    for (const wallClock of ['08:09', '08:11', '08:13']) {
      await tick(`2027-04-01 ${wallClock}`);
    }

    expect(references).toEqual([chargeId, `${chargeId}-replaced`]);
    expect(await billIssuedPages()).toEqual([pageOf(`${chargeId}-replaced`)]);
  });

  it('sends nothing when the charge is replaced while the email waits for the Bill’s lock', async () => {
    steerable.steer('getPaymentInstructions', async () => {
      throw new Error('The provider is down.');
    });
    const { billId, chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');
    const payments = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    });

    // Pagar agora holds the Bill's lock while it replaces the payable charge.
    const holder = await connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM bill WHERE id = $1 FOR UPDATE', [
        billId,
      ]);
      const emailing = new DrizzleUnitOfWork({ db }).run((tx) =>
        payments.moneyNotices.emailBillIssued({
          billId,
          chargeReference: chargeId,
          paymentUrl: pageOf(chargeId),
          tx,
        }),
      );
      await waitForWaiters({
        holder,
        count: 1,
        query: 'from "bill"%for update',
      });
      await holder.query(
        `UPDATE charge SET reference = reference || '-replaced'
         WHERE bill_id = $1 AND state = 'payable'`,
        [billId],
      );
      await holder.query('COMMIT');
      await emailing;
    } finally {
      await holder.end();
    }

    expect(await billIssuedPages()).toEqual([]);
    // list-order: one Bill by primary key
    const [row] = await db
      .select({ emailedAt: bill.issuedEmailedAt })
      .from(bill)
      .where(eq(bill.id, billId));
    expect(row?.emailedAt).toBeNull();
  });

  it('holds the bell and the email until 08:00 in the Church’s time zone, then queues both together, once', async () => {
    const { billId } = await chargedAprilWithFinance();
    const [issued] = await toldMarks(billId);
    expect(issued).toEqual({ toldAt: null, emailedAt: null });
    for (const wallClock of ['00:09', '03:00', '07:59']) {
      await tick(`2027-04-01 ${wallClock}`);
      expect(await queued(), wallClock).toEqual([]);
    }

    const told = [
      ...toOwnerAndFinance('bill_issued'),
      TRANSACTIONAL_BILL_ISSUED,
    ].toSorted();
    for (const wallClock of ['08:00', '08:02', '12:00', '23:59']) {
      await tick(`2027-04-01 ${wallClock}`);
      expect(await addressees(), wallClock).toEqual(told);
    }
    await tick('2027-04-02 08:00');
    expect(await addressees()).toEqual(told);
  });

  it('follows a Church in another time zone, one hour behind', async () => {
    await buildPayingWithFinance();
    await db
      .update(church)
      .set({ timezone: 'America/Manaus' })
      .where(eq(church.id, CHURCH));
    // 00:05 in Manaus is 01:05 in São Paulo.
    await tick('2027-04-01 01:05');
    await billIdOf(APRIL);
    await tick('2027-04-01 08:59');
    expect(await queued()).toEqual([]);

    await tick('2027-04-01 09:00');
    expect(await addressees()).toEqual(toOwnerAndFinance('bill_issued'));
  });

  it('catches up later the same day after a server down at 08:00, from what is stored', async () => {
    await chargedAprilWithFinance();
    expect(await queued()).toEqual([]);

    // Nothing ran between: a job built only now finds the Bill untold.
    at('2027-04-01 15:30');
    const job = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    }).jobs.find(({ name }) => name === 'billing.notify-bills-issued');
    await job?.run();
    await job?.run();

    expect(await addressees()).toEqual(
      [
        ...toOwnerAndFinance('bill_issued'),
        TRANSACTIONAL_BILL_ISSUED,
      ].toSorted(),
    );
  });

  it('tells of a Bill issued after 08:00 at once', async () => {
    await buildPayingWithFinance();
    await tick('2027-04-01 10:00');
    await tick('2027-04-01 10:02');

    expect(await addressees()).toEqual(toOwnerAndFinance('bill_issued'));
  });

  it('never tells of a Bill paid before 08:00, only that it was paid', async () => {
    const { chargeId } = await chargedAprilWithFinance();
    at('2027-04-01 07:00');
    const { eventId } = await fake.confirm({ chargeId });
    await deliver(eventId);
    await tick('2027-04-01 07:02');
    await tick('2027-04-01 08:00');

    expect(await addressees()).toEqual(
      [
        ...toOwnerAndFinance('payment_confirmed'),
        `billing.transactional payment-confirmed → ${PAYER_PROFILE.email}`,
      ].toSorted(),
    );
  });

  it('sends nothing for a forgiven Bill, a R$ 0 one, or one whose Church was deleted (Q24)', async () => {
    providerDown();
    await buildPayingWithFinance();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await tick('2027-04-01 00:05');
    const billId = await billIdOf(APRIL);

    // Each past 08:00 and the 6 hours, when an unpaid Bill would be told of without the link.
    for (const [wallClock, change] of [
      ['08:00', { status: 'forgiven', forgivenReason: 'below_minimum' }],
      [
        '08:02',
        { status: 'nothing-to-pay', forgivenReason: null, totalCentavos: 0 },
      ],
      [
        '08:04',
        { status: 'unpaid', totalCentavos: APRIL_TOTAL, churchId: null },
      ],
    ] as const) {
      await db.update(bill).set(change).where(eq(bill.id, billId));
      await tick(`2027-04-01 ${wallClock}`);
      expect(await queued(), wallClock).toEqual([]);
    }
  });
});

describe('payment confirmed', () => {
  it('is queued once per Bill becoming paid: a bell to the Owner and Finance and the Transactional email', async () => {
    const { billId, chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');

    at('2027-04-05 10:00');
    const { eventId } = await fake.confirm({ chargeId });
    await deliver(eventId);
    await tick('2027-04-05 10:02');
    // The same event again, and a reconciling read: the Bill is already paid.
    await deliver(eventId);
    await tick('2027-04-05 10:04');

    const facts = {
      billId,
      month: APRIL,
      amountCentavos: APRIL_TOTAL,
      paidOn: '2027-04-05',
      churchLogoUrl: null,
      churchAccent: null,
    };
    expect((await queued()).filter(({ to }) => to.includes('payment'))).toEqual(
      [
        ...toOwnerAndFinance('payment_confirmed').map((to) => ({
          to,
          data: facts,
        })),
        {
          to: `billing.transactional payment-confirmed → ${PAYER_PROFILE.email}`,
          data: facts,
        },
      ].toSorted((a, b) => a.to.localeCompare(b.to)),
    );
    expect(reporter.reports).toEqual([]);
  });

  it('is not queued when one apply learns the Bill was paid and refunded', async () => {
    const { chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');

    at('2027-04-05 10:00');
    const confirmed = await fake.confirm({ chargeId });
    const refunded = await fake.refund({ chargeId });
    await deliver(confirmed.eventId);
    await deliver(refunded.eventId);
    await tick('2027-04-05 10:02');

    expect(await addressees()).not.toContainEqual(
      expect.stringContaining('payment'),
    );
  });
});

describe('payment attempt failed', () => {
  it('queues a bell and email to the Owner and Finance and the Transactional email, never for a forgiven Bill', async () => {
    const { billId, chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');
    const payments = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    });
    const unitOfWork = new DrizzleUnitOfWork({ db });
    const fail = () =>
      unitOfWork.run((tx) =>
        payments.moneyNotices.tellPaymentAttemptFailed({
          billId,
          attemptedOn: parseCalendarDay({ value: '2027-04-10' }),
          nextAttemptOn: parseCalendarDay({ value: '2027-04-13' }),
          paymentUrl: null,
          tx,
        }),
      );

    await fail();
    const facts = {
      billId,
      amountCentavos: APRIL_TOTAL,
      attemptedOn: '2027-04-10',
      nextAttemptOn: '2027-04-13',
      churchLogoUrl: null,
      churchAccent: null,
    };
    const failed = async () =>
      (await queued()).filter(({ to }) => to.includes('attempt'));
    expect(await failed()).toEqual(
      [
        ...toOwnerAndFinance('payment_attempt_failed').map((to) => ({
          to,
          data: facts,
        })),
        {
          to: `billing.transactional payment-attempt-failed → ${PAYER_PROFILE.email}`,
          data: { ...facts, paymentUrl: null, chargeReference: chargeId },
        },
      ].toSorted((a, b) => a.to.localeCompare(b.to)),
    );

    await db
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(eq(bill.id, billId));
    await fail();
    expect(await failed()).toHaveLength(3);
  });

  it('gives the billing email the provider’s page as its button, and the bell no page', async () => {
    const { billId, chargeId } = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');
    const payments = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    });
    const paymentUrl = pageOf(chargeId);
    await new DrizzleUnitOfWork({ db }).run((tx) =>
      payments.moneyNotices.tellPaymentAttemptFailed({
        billId,
        attemptedOn: parseCalendarDay({ value: '2027-04-10' }),
        nextAttemptOn: null,
        paymentUrl,
        tx,
      }),
    );

    const failed = (await queued()).filter(({ to }) => to.includes('attempt'));
    expect(
      failed.map(({ to, data }) => ({ to, paymentUrl: data.paymentUrl })),
    ).toEqual(
      [
        ...toOwnerAndFinance('payment_attempt_failed').map((to) => ({
          to,
          paymentUrl: undefined,
        })),
        {
          to: `billing.transactional payment-attempt-failed → ${PAYER_PROFILE.email}`,
          paymentUrl,
        },
      ].toSorted((a, b) => a.to.localeCompare(b.to)),
    );

    const drained = await app().root.outboxDrainer.drainOnce({ limit: 50 });
    expect(drained.failed).toBe(0);
    const [email] = app().emailSender.delivered.filter(
      ({ payload }) =>
        payload.kind === 'billing.payment-attempt-failed' &&
        payload.to === PAYER_PROFILE.email,
    );
    // The billing email's reader may have no login: no "em Faturamento".
    expect(email?.request.text).toContain(
      `${m.email_action_pay_bill()}: ${paymentUrl}`,
    );
    expect(email?.request.text).toContain(
      m.notification_payment_attempt_failed_body_last_email({
        amount: formatCentavos({ centavos: APRIL_TOTAL, locale: 'pt-BR' }),
        date: '10/04/2027',
      }),
    );
    expect(email?.request.text).not.toContain('Faturamento');
  });
});

describe('the Transactional email', () => {
  it('goes out in the Church’s language, with the link, and never to a member', async () => {
    let english: UserHeaderApp | undefined;
    try {
      english = await startUserHeaderApp({
        config: { ...appConfig, defaultLocale: 'en' },
        errorReporter: reporter,
        paymentProvider: steerable.provider,
      });
      const server = english;
      await buildPayingWithFinance();
      at('2027-03-20 10:00');
      await saveBillingProfile({ server, as: OWNER, church: CHURCH });
      for (const wallClock of ['00:05', '00:07', '08:00']) {
        await runTimedWorkAt(server, saoPaulo(`2027-04-01 ${wallClock}`));
      }
      const drained = await server.root.outboxDrainer.drainOnce({ limit: 50 });
      expect(drained.failed).toBe(0);

      const subject = m.notification_bill_issued_title(
        { month: 'April 2027' },
        { locale: 'en' },
      );
      const sent = server.emailSender.delivered.map(({ payload, request }) => ({
        to: payload.to,
        kind: payload.kind,
        subject: request.subject,
        footer: request.text.includes(
          m.email_footer_billing_email({ churchName: SLUG }, { locale: 'en' }),
        ),
      }));
      expect(
        sent.toSorted((a, b) => String(a.to).localeCompare(String(b.to))),
      ).toEqual([
        {
          to: `${FINANCE}@modules.test`,
          kind: 'billing.bill-issued',
          subject,
          footer: false,
        },
        {
          to: `${OWNER}@modules.test`,
          kind: 'billing.bill-issued',
          subject,
          footer: false,
        },
        {
          to: PAYER_PROFILE.email,
          kind: 'billing.bill-issued',
          subject,
          footer: true,
        },
      ]);
    } finally {
      await english?.app.close();
    }
  });
});

describe('a billing email whose Bill or charge changed before it was delivered (#1913)', () => {
  const ATTEMPT_FAILED = `billing.transactional payment-attempt-failed → ${PAYER_PROFILE.email}`;

  beforeEach(() => {
    app().emailSender.delivered.length = 0;
  });

  /** April's Bill charged and its billing email queued, nothing delivered. */
  async function queuedApril() {
    steerPages();
    const charged = await chargedAprilWithFinance();
    await tick('2027-04-01 08:09');
    expect(await billIssuedPages()).toEqual([pageOf(charged.chargeId)]);
    return charged;
  }

  /** Another charge took the payable one's place, as after "Pagar agora". */
  async function replaceCharge(reference: string) {
    const next = `${reference}-replaced`;
    await db
      .update(charge)
      .set({ reference: next })
      .where(eq(charge.reference, reference));
    return next;
  }

  async function drainAt(wallClock: string) {
    at(wallClock);
    return app().root.outboxDrainer.drainOnce({ limit: 50 });
  }

  /** What the billing address got: each email's kind and text. */
  const received = () =>
    app()
      .emailSender.delivered.filter(
        ({ payload }) => payload.to === PAYER_PROFILE.email,
      )
      .map(({ payload, request }) => ({
        kind: payload.kind,
        text: request.text,
      }));

  async function issuedEmailedAt(billId: string) {
    // list-order: one Bill by primary key
    const [row] = await db
      .select({ emailedAt: bill.issuedEmailedAt })
      .from(bill)
      .where(eq(bill.id, billId));
    return row?.emailedAt ?? null;
  }

  const failAttempt = (billId: string, paymentUrl: string | null) =>
    new DrizzleUnitOfWork({ db }).run((tx) =>
      buildPayments({
        provider: steerable.provider,
        errorReporter: reporter,
      }).moneyNotices.tellPaymentAttemptFailed({
        billId,
        attemptedOn: parseCalendarDay({ value: '2027-04-10' }),
        nextAttemptOn: null,
        paymentUrl,
        tx,
      }),
    );

  it('Bill issued with a replaced charge’s link never goes: the next run sends the working one, once', async () => {
    const { billId, chargeId } = await queuedApril();
    const next = await replaceCharge(chargeId);

    expect((await drainAt('2027-04-01 08:10')).failed).toBe(0);
    expect(received()).toEqual([]);
    expect(await issuedEmailedAt(billId)).toBeNull();

    for (const wallClock of ['08:11', '08:13', '08:15']) {
      await tick(`2027-04-01 ${wallClock}`);
      expect((await drainAt(`2027-04-01 ${wallClock}`)).failed).toBe(0);
    }
    expect(received()).toHaveLength(1);
    expect(received()[0]?.text).toContain(`${pageOf(next)}`);
    expect(await billIssuedPages()).toHaveLength(2);
  });

  it('a prepared email retried after the charge was replaced is not sent with the old link', async () => {
    const { chargeId } = await queuedApril();
    const busy = vi
      .spyOn(app().emailSender, 'deliver')
      .mockRejectedValue(
        new EmailSendError({ message: 'busy', retryable: true }),
      );
    expect((await drainAt('2027-04-01 08:10')).failed).toBeGreaterThan(0);
    busy.mockRestore();
    const next = await replaceCharge(chargeId);

    await drainAt('2027-04-01 08:20');
    expect(received()).toEqual([]);
    await tick('2027-04-01 08:21');
    await drainAt('2027-04-01 08:22');

    expect(received()).toHaveLength(1);
    expect(received()[0]?.text).toContain(pageOf(next));
  });

  it('a Bill with no payable charge at delivery waits for its next one', async () => {
    const { billId, chargeId } = await queuedApril();
    await db
      .update(charge)
      .set({ state: 'cancelled' })
      .where(eq(charge.reference, chargeId));

    expect((await drainAt('2027-04-01 08:10')).failed).toBe(0);

    expect(received()).toEqual([]);
    expect(await issuedEmailedAt(billId)).toBeNull();
  });

  it('a row queued before the charge was stored on it is replaced once', async () => {
    const { chargeId } = await queuedApril();
    await db
      .update(outboxMessage)
      .set({ payload: sql`${outboxMessage.payload} - 'chargeReference'` })
      .where(eq(outboxMessage.kind, 'billing.transactional'));

    for (const wallClock of ['08:10', '08:12', '08:14']) {
      expect((await drainAt(`2027-04-01 ${wallClock}`)).failed).toBe(0);
      await tick(`2027-04-01 ${wallClock}`);
    }

    expect(received()).toHaveLength(1);
    expect(received()[0]?.text).toContain(pageOf(chargeId));
  });

  it('a crash between clearing the mark and settling the row keeps both as they were: one email in the end', async () => {
    const { billId, chargeId } = await queuedApril();
    const next = await replaceCharge(chargeId);
    const { prototype } = DrizzleBillNoticeRepository;
    const { clearIssuedEmailed } = prototype;
    vi.spyOn(prototype, 'clearIssuedEmailed').mockImplementationOnce(
      async function (this: DrizzleBillNoticeRepository, input) {
        await clearIssuedEmailed.call(this, input);
        throw new Error('planted: the server died');
      },
    );

    expect((await drainAt('2027-04-01 08:10')).failed).toBe(1);
    expect(await issuedEmailedAt(billId)).not.toBeNull();
    // Still marked, so the job queues nothing beside the row still waiting.
    await tick('2027-04-01 08:11');
    expect(await billIssuedPages()).toHaveLength(1);

    for (const wallClock of ['08:20', '08:22', '08:24']) {
      expect((await drainAt(`2027-04-01 ${wallClock}`)).failed).toBe(0);
      await tick(`2027-04-01 ${wallClock}`);
    }
    expect(received()).toHaveLength(1);
    expect(received()[0]?.text).toContain(pageOf(next));
    expect(await billIssuedPages()).toHaveLength(2);
  });

  it('a failed attempt’s email with a replaced link goes without a button, asking the provider nothing', async () => {
    const { billId, chargeId } = await queuedApril();
    await drainAt('2027-04-01 08:10');
    app().emailSender.delivered.length = 0;
    at('2027-04-10 09:00');
    await failAttempt(billId, pageOf(chargeId));
    await replaceCharge(chargeId);
    let providerCalls = 0;
    steerable.steer('getPaymentInstructions', async () => {
      providerCalls += 1;
      throw new Error('The provider is slow.');
    });

    expect((await drainAt('2027-04-10 09:01')).failed).toBe(0);
    expect(received()).toEqual([]);
    expect((await drainAt('2027-04-10 09:02')).failed).toBe(0);
    await drainAt('2027-04-10 09:03');

    expect(received()).toHaveLength(1);
    expect(received()[0]?.kind).toBe('billing.payment-attempt-failed');
    expect(received()[0]?.text).not.toContain('https://pay.example.test');
    const rows = (await queued()).filter(({ to }) => to === ATTEMPT_FAILED);
    expect(rows).toHaveLength(2);
    expect(providerCalls).toBe(0);
  });

  it.each([
    'paid',
    'waived',
  ])('a Bill %s before delivery: only Payment confirmed goes', async (settled) => {
    const { billId, chargeId } = await queuedApril();
    const emailedAt = await issuedEmailedAt(billId);
    at('2027-04-05 10:00');
    await failAttempt(billId, pageOf(chargeId));
    await failAttempt(billId, null);
    const payments = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    });
    await new DrizzleUnitOfWork({ db }).run((tx) =>
      payments.moneyNotices.tellGraceNotice({
        billId,
        notice: { kind: 'overdue', stage: 'first', lockOn: null },
        nothingToLock: false,
        hasPayer: true,
        tx,
      }),
    );
    if (settled === 'paid') {
      const { eventId } = await fake.confirm({ chargeId });
      await deliver(eventId);
      await tick('2027-04-05 10:02');
    } else {
      await db
        .update(bill)
        .set({ status: 'forgiven', forgivenReason: 'waived' })
        .where(eq(bill.id, billId));
    }

    expect((await drainAt('2027-04-05 10:03')).failed).toBe(0);
    await tick('2027-04-05 10:04');
    await drainAt('2027-04-05 10:05');

    expect(received().map(({ kind }) => kind)).toEqual(
      settled === 'paid' ? ['billing.payment-confirmed'] : [],
    );
    expect(await issuedEmailedAt(billId)).toEqual(emailedAt);
  });

  it('a Bill waived between the read and its lock keeps its mark, and nothing goes', async () => {
    const { billId, chargeId } = await queuedApril();
    await replaceCharge(chargeId);
    const { prototype } = DrizzleChargeRepository;
    const { findPayableCharge } = prototype;
    vi.spyOn(prototype, 'findPayableCharge').mockImplementationOnce(
      async function (this: DrizzleChargeRepository, input) {
        const found = await findPayableCharge.call(this, input);
        await db
          .update(bill)
          .set({ status: 'forgiven', forgivenReason: 'waived' })
          .where(eq(bill.id, billId));
        return found;
      },
    );

    expect((await drainAt('2027-04-01 08:10')).failed).toBe(0);

    expect(received()).toEqual([]);
    expect(await issuedEmailedAt(billId)).not.toBeNull();
  });
});
