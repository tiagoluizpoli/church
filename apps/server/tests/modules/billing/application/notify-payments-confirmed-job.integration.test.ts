import {
  bill,
  organization,
  outboxMessage,
  serviceInvoice,
  user,
} from '@church/db';
import {
  addMilliseconds,
  now,
  parseCalendarDay,
  setTestClock,
} from '@lunalabs/time';
import { eq, isNull } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildFakeInvoiceProvider } from '@/main/di/billing-provider';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { runTimedWorkAt, saoPaulo } from '@/tests/test-support/bills';
import {
  CHURCH,
  type ChargedBill,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  raceOnChurchLock,
  raceOnLock,
} from '@/tests/test-support/church-lock-holder';
import { insertBill } from '@/tests/test-support/invoice-bills';
import { SteerableInvoiceProvider } from '@/tests/test-support/invoice-jobs';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import {
  billStateOf,
  buildPayments,
  chargesOf,
  PAYER_PROFILE,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import { startUserHeaderApp } from '@/tests/test-support/user-header-app';

// The app's own jobs, from the payment to the message. March 2027's Bill is
// R$ 99,00 = 9900 centavos; its payment is learnt on Fri 05/03 at 09:00.
// The tax values are made up.

const JOB = 'billing.notify-payments-confirmed';
const OPEN = { opensOn: '2027-03-01', taxValues: MADE_UP_TAX_VALUES };
const LEARNT = '2027-03-05 09:00';

const invoiceFake = buildFakeInvoiceProvider({ database: db });
const invoices = new SteerableInvoiceProvider(invoiceFake);
const {
  fake,
  steerable,
  reporter,
  app,
  at,
  tick,
  buildPaying,
  chargedBillOf,
  deliver,
} = chargesHarness({ invoiceProvider: invoices.provider });

const logged: string[] = [];

/** One server's job by name: two of these are two servers. */
function jobOf(name: string) {
  const job = buildPayments({
    provider: steerable.provider,
    invoiceProvider: invoices.provider,
    errorReporter: reporter,
    logError: (line) => logged.push(line),
  }).jobs.find((candidate) => candidate.name === name);
  if (!job) throw new Error(`No job ${name}`);
  return job;
}

const notifyAt = (wallClock: string) => {
  at(wallClock);
  return jobOf(JOB).run();
};

const chargedMarch = () =>
  chargedBillOf({ month: '2027-03-01', payerSavedAt: '2027-02-20 10:00' });

/** The provider's event, applied at that moment; no other job runs. */
async function learn(eventId: string, wallClock: string) {
  at(wallClock);
  await deliver(eventId);
  await jobOf('billing.process-payment-events').run();
}

/** The payment made and learnt at that moment. */
async function pay(chargeId: string, wallClock: string) {
  at(wallClock);
  await learn((await fake.confirm({ chargeId })).eventId, wallClock);
}

async function refund(chargeId: string, wallClock: string) {
  at(wallClock);
  await learn((await fake.refund({ chargeId })).eventId, wallClock);
}

async function paidMarch(): Promise<ChargedBill> {
  const march = await chargedMarch();
  await pay(march.chargeId, LEARNT);
  return march;
}

/** March paid, and its invoice sent by the 09:10 run. */
async function paidAndSent(): Promise<ChargedBill & { invoiceId: string }> {
  const march = await paidMarch();
  await tick('2027-03-05 09:10');
  return { ...march, invoiceId: await invoiceIdOf(march.billId) };
}

/** The same, authorised by 09:40 and written to its row, with no message yet. */
async function paidAndAuthorised() {
  const march = await paidAndSent();
  await invoiceFake.authorise({ invoiceId: march.invoiceId });
  await db
    .update(serviceInvoice)
    .set({ state: 'authorised' })
    .where(eq(serviceInvoice.billId, march.billId));
  at('2027-03-05 09:40');
  return march;
}

/** The Bill's one invoice at the provider. */
async function invoiceIdOf(billId: string): Promise<string> {
  // list-order: the test's Bill has one row
  const [row] = await db
    .select({ id: serviceInvoice.providerInvoiceId })
    .from(serviceInvoice)
    .where(eq(serviceInvoice.billId, billId));
  if (!row?.id) throw new Error('The invoice was not sent');
  return row.id;
}

const linkOf = (invoiceId: string) =>
  `https://fake-invoices.invalid/${invoiceId}.pdf`;

const BELL = `payment_confirmed → ${OWNER}`;
const EMAIL = `email → ${PAYER_PROFILE.email}`;

interface Message {
  to: string;
  invoice: unknown;
  invoiceUrl: unknown;
}

/** Every "Payment confirmed" queued so far, by addressee. */
async function messages(): Promise<Message[]> {
  // list-order: sorted below by addressee
  const rows = await db
    .select({ kind: outboxMessage.kind, payload: outboxMessage.payload })
    .from(outboxMessage);
  return rows
    .flatMap(({ kind, payload }) => {
      const row = payload as Record<string, unknown>;
      if (kind === 'billing.transactional') {
        const { notice, to, invoice, invoiceUrl } = row;
        return notice === 'payment-confirmed'
          ? [{ to: `email → ${to}`, invoice, invoiceUrl }]
          : [];
      }
      if (row.kind !== 'payment_confirmed') return [];
      const { userId } = row.to as { userId: string };
      const { invoice, invoiceUrl } = row.data as Record<string, unknown>;
      return [{ to: `payment_confirmed → ${userId}`, invoice, invoiceUrl }];
    })
    .toSorted((a, b) => a.to.localeCompare(b.to));
}

/** The bell never carries the link. */
const withLink = (url: string): Message[] => [
  { to: EMAIL, invoice: 'ready', invoiceUrl: url },
  { to: BELL, invoice: 'ready', invoiceUrl: undefined },
];

const saying = (invoice: string | undefined): Message[] => [
  { to: EMAIL, invoice, invoiceUrl: undefined },
  { to: BELL, invoice, invoiceUrl: undefined },
];
const WITHOUT_LINK = saying('later');
/** As the message was before invoices: no word about one. */
const NO_MENTION = saying(undefined);

beforeEach(async () => {
  invoices.reset();
  logged.length = 0;
  await storeInvoiceSettings(OPEN);
});

describe('the wait for the invoice', () => {
  it('ends when it is authorised: one bell and one email with its link', async () => {
    const { invoiceId } = await paidAndSent();
    expect(await messages()).toEqual([]);

    await invoiceFake.authorise({ invoiceId });
    await tick('2027-03-05 09:40');
    await tick('2027-03-05 09:41');
    await tick('2027-03-05 09:42');
    expect(await messages()).toEqual(withLink(linkOf(invoiceId)));
  });

  it('ends 24 hours after we learnt of the payment, and an invoice authorised later sends no second', async () => {
    const { invoiceId } = await paidAndSent();
    await tick('2027-03-06 08:59');
    expect(await messages()).toEqual([]);
    await tick('2027-03-06 09:00');
    expect(await messages()).toEqual(WITHOUT_LINK);

    await invoiceFake.authorise({ invoiceId });
    await tick('2027-03-06 09:30');
    await tick('2027-03-06 09:41');
    await tick('2027-03-07 09:41');
    expect(await messages()).toEqual(WITHOUT_LINK);
  });

  it('is the same 24 hours when it was refused', async () => {
    const { billId, invoiceId } = await paidAndSent();
    await invoiceFake.refuse({ invoiceId });
    await tick('2027-03-05 10:00');
    expect(
      await db
        .select({ state: serviceInvoice.state })
        .from(serviceInvoice)
        .where(eq(serviceInvoice.billId, billId)),
    ).toEqual([{ state: 'refused' }]);
    await tick('2027-03-06 08:59');
    expect(await messages()).toEqual([]);
    await tick('2027-03-06 09:00');
    expect(await messages()).toEqual(WITHOUT_LINK);
  });

  it('goes on while a cancellation is in progress, until the city denies it', async () => {
    const { billId, invoiceId } = await paidAndAuthorised();
    const cancelledAt = (column: 'cancelRequestedAt' | 'cancelDeniedAt') =>
      db
        .update(serviceInvoice)
        .set({ [column]: new Date(saoPaulo('2027-03-05 09:39')) })
        .where(eq(serviceInvoice.billId, billId));
    await cancelledAt('cancelRequestedAt');
    await notifyAt('2027-03-05 09:41');
    expect(await messages()).toEqual([]);

    await cancelledAt('cancelDeniedAt');
    await notifyAt('2027-03-05 09:42');
    expect(await messages()).toEqual(withLink(linkOf(invoiceId)));
  });

  it('starts anew from the new payment after a refund', async () => {
    const { billId, chargeId } = await paidAndSent();
    await refund(chargeId, '2027-03-05 12:00');
    expect(await billStateOf(billId)).toMatchObject({ status: 'unpaid' });
    await tick('2027-03-05 12:02');
    await tick('2027-03-06 09:00');
    expect(await messages()).toEqual([]);

    await tick('2027-03-06 09:02');
    const again = (await chargesOf(billId)).find(
      ({ reference }) => reference !== chargeId,
    );
    await pay(again?.reference ?? '', '2027-03-08 10:00');
    await tick('2027-03-09 09:59');
    expect(await messages()).toEqual([]);
    await tick('2027-03-09 10:00');
    expect(await messages()).toEqual(WITHOUT_LINK);
  });

  it('is dropped by a refund: paid again with invoices off, it is told once', async () => {
    const { billId, chargeId } = await paidAndSent();
    await refund(chargeId, '2027-03-05 12:00');
    await storeInvoiceSettings({});
    await tick('2027-03-05 12:02');
    const again = (await chargesOf(billId)).find(
      ({ reference }) => reference !== chargeId,
    );
    await pay(again?.reference ?? '', '2027-03-08 10:00');
    expect(await messages()).toEqual(NO_MENTION);
    await tick('2027-03-08 10:01');
    expect(await messages()).toEqual(NO_MENTION);
  });

  it('ends with no message once the Church is deleted', async () => {
    const { billId } = await paidAndSent();
    at('2027-03-05 12:00');
    await new DrizzleUnitOfWork({ db }).run(async (tx) => {
      await app().root.churchDeletionBilling.beforeChurchDeleted({
        churchId: ChurchId.from(CHURCH),
        tx,
      });
      await getClient({ db, tx })
        .delete(organization)
        .where(eq(organization.id, CHURCH));
    });
    await tick('2027-03-06 09:00');
    // The Bill stays, still paid, and its wait with it.
    expect(await billStateOf(billId)).toMatchObject({ status: 'paid' });
    expect(await messages()).toEqual([]);
  });

  it.each([
    ['invoices switched off', {}],
    [
      'the start date moved past the payment',
      { ...OPEN, opensOn: '2027-03-06' },
    ],
  ])('ends at the next run with %s before the Bill had a row', async (_, settings) => {
    await paidMarch();
    expect(await messages()).toEqual([]);
    await storeInvoiceSettings(settings);
    await tick('2027-03-05 09:01');
    await tick('2027-03-05 09:12');
    expect(await messages()).toEqual(NO_MENTION);
  });

  it('goes on when invoices are switched off after the Bill has a row', async () => {
    const { invoiceId } = await paidAndSent();
    await storeInvoiceSettings({});
    await tick('2027-03-05 09:20');
    expect(await messages()).toEqual([]);
    await invoiceFake.authorise({ invoiceId });
    await tick('2027-03-05 09:40');
    await tick('2027-03-05 09:41');
    expect(await messages()).toEqual(withLink(linkOf(invoiceId)));
  });
});

describe('a payment that waits for no invoice', () => {
  const [FIRST_VALUE] = Object.keys(MADE_UP_TAX_VALUES);

  it.each([
    ['no start date', { taxValues: MADE_UP_TAX_VALUES }],
    ['a malformed start date', { ...OPEN, opensOn: '01/03/2027' }],
    ['a start date that is no text', { ...OPEN, opensOn: { day: 1 } }],
    ['no values', { opensOn: OPEN.opensOn }],
    [
      'a value missing',
      {
        ...OPEN,
        taxValues: Object.fromEntries(
          Object.entries(MADE_UP_TAX_VALUES).filter(
            ([key]) => key !== FIRST_VALUE,
          ),
        ),
      },
    ],
    ['malformed values', { ...OPEN, taxValues: 'made up' }],
  ])('is applied and told at once with %s, and never again', async (_case, settings) => {
    await storeInvoiceSettings(settings);
    const { billId } = await paidMarch();
    expect(await billStateOf(billId)).toMatchObject({ status: 'paid' });
    expect(await messages()).toEqual(NO_MENTION);

    await storeInvoiceSettings(OPEN);
    await tick('2027-03-05 09:10');
    await tick('2027-03-06 09:10');
    expect(await messages()).toEqual(NO_MENTION);
  });

  it('is told at once when paid before the start date, also once that date moves back', async () => {
    const { chargeId } = await chargedBillOf({
      month: '2027-02-01',
      payerSavedAt: '2027-01-20 10:00',
    });
    at('2027-02-28 15:00');
    const { eventId } = await fake.confirm({ chargeId });
    await learn(eventId, '2027-03-01 09:00');
    expect(await messages()).toEqual(NO_MENTION);

    await storeInvoiceSettings({ ...OPEN, opensOn: '2027-02-01' });
    await tick('2027-03-01 09:10');
    await tick('2027-03-02 09:10');
    expect(await messages()).toEqual(NO_MENTION);
  });

  it('gets no message when it was paid before the wait existed', async () => {
    await buildPaying();
    at('2027-02-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await insertBill({
      churchId: CHURCH,
      month: parseCalendarDay({ value: '2027-03-01' }),
      status: 'paid',
      totalCentavos: 9900,
      paidOn: parseCalendarDay({ value: '2027-03-05' }),
    });
    await notifyAt('2027-03-05 09:01');
    await notifyAt('2027-03-07 09:01');
    expect(await messages()).toEqual([]);
  });
});

describe('BILLING_PROVIDER=off for three days', () => {
  /** The server runs with no provider from Friday noon to Monday. */
  async function threeDaysOff() {
    const off = await startUserHeaderApp({
      paymentProvider: null,
      invoiceProvider: null,
    });
    try {
      for (const wallClock of ['2027-03-05 12:00', '2027-03-07 12:00']) {
        await runTimedWorkAt(off, saoPaulo(wallClock));
      }
    } finally {
      await off.app.close();
    }
    expect(await messages()).toEqual([]);
  }

  it('sends at the first run after it, once, with no link', async () => {
    await paidAndSent();
    await threeDaysOff();
    await notifyAt('2027-03-08 12:00');
    await notifyAt('2027-03-08 12:01');
    expect(await messages()).toEqual(WITHOUT_LINK);
  });

  it('sends the link of an invoice authorised before it', async () => {
    const { invoiceId } = await paidAndAuthorised();
    await threeDaysOff();
    await notifyAt('2027-03-08 12:00');
    await notifyAt('2027-03-08 12:01');
    expect(await messages()).toEqual(withLink(linkOf(invoiceId)));
  });

  it('sends nothing for a Bill refunded meanwhile', async () => {
    const { chargeId } = await paidAndAuthorised();
    await threeDaysOff();
    await refund(chargeId, '2027-03-08 11:59');
    await notifyAt('2027-03-08 12:00');
    expect(await messages()).toEqual([]);
  });
});

describe('the PDF link', () => {
  const SECRET = `payer ${PAYER_PROFILE.email} https://secret.invalid/x.pdf`;
  const unreachable = () => Promise.reject(new TypeError(SECRET));

  it('unread, holds bell and email until it is read', async () => {
    const { billId, invoiceId } = await paidAndAuthorised();
    invoices.steer('read', unreachable);
    await expect(notifyAt('2027-03-05 09:41')).rejects.toThrow(TypeError);
    expect(await messages()).toEqual([]);
    expect(logged).toEqual([
      `[${JOB}] invoice failed bill=${billId} error=TypeError`,
    ]);

    invoices.release('read');
    await notifyAt('2027-03-05 09:42');
    expect(await messages()).toEqual(withLink(linkOf(invoiceId)));
  });

  it('unread for 24 hours, lets the message go without it, once', async () => {
    await paidAndAuthorised();
    invoices.steer('read', unreachable);
    await expect(notifyAt('2027-03-06 08:59')).rejects.toThrow(TypeError);
    expect(await messages()).toEqual([]);
    await expect(notifyAt('2027-03-06 09:00')).rejects.toThrow(TypeError);
    expect(await messages()).toEqual(WITHOUT_LINK);
    await notifyAt('2027-03-06 09:01');
    expect(await messages()).toEqual(WITHOUT_LINK);
  });

  it.each([
    ['missing', null],
    ['no address', 'not a link'],
    ['no web page', 'javascript:alert(1)'],
  ])('%s, counts as unread', async (_, pdfUrl) => {
    const { invoiceId } = await paidAndAuthorised();
    invoices.steer('read', async (input) => {
      const read = await invoiceFake.read(input);
      return read && { ...read, pdfUrl };
    });
    await notifyAt('2027-03-05 09:41');
    expect(await messages()).toEqual([]);
    invoices.release('read');
    await notifyAt('2027-03-05 09:42');
    expect(await messages()).toEqual(withLink(linkOf(invoiceId)));
  });

  it('is not read, nor waited for, when only the bell goes', async () => {
    await paidAndAuthorised();
    await db
      .update(user)
      .set({ email: PAYER_PROFILE.email })
      .where(eq(user.id, OWNER));
    invoices.reset();
    invoices.steer('read', unreachable);
    await notifyAt('2027-03-05 09:41');
    expect(await messages()).toEqual([
      { to: BELL, invoice: 'ready', invoiceUrl: undefined },
    ]);
    expect(invoices.inputsOf('read')).toEqual([]);
  });

  it('is the email’s button, and never in the bell or the log', async () => {
    const { invoiceId } = await paidAndAuthorised();
    await tick('2027-03-05 09:41');
    app().emailSender.delivered.length = 0;
    const drained = await app().root.outboxDrainer.drainOnce({ limit: 50 });
    expect(drained.failed).toBe(0);
    // Payment confirmed is a bell to the Owner, and an email to the billing email.
    expect(
      app().emailSender.delivered.flatMap(({ payload, request }) =>
        payload.kind === 'billing.payment-confirmed'
          ? [
              {
                to: payload.to,
                linked: request.text.includes(linkOf(invoiceId)),
              },
            ]
          : [],
      ),
    ).toEqual([{ to: PAYER_PROFILE.email, linked: true }]);
    const inbox = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: '/notifications',
    });
    expect(inbox.statusCode, inbox.body).toBe(200);
    expect(inbox.json().items).toContainEqual(
      expect.objectContaining({
        kind: 'payment_confirmed',
        data: expect.objectContaining({ invoice: 'ready' }),
      }),
    );
    expect(inbox.body).not.toContain('fake-invoices.invalid');
    expect(JSON.stringify([app().logLines, logged])).not.toContain(
      'fake-invoices.invalid',
    );
  });

  it('that hangs for more Bills than a run can ask holds back none past its 24 hours', async () => {
    await buildPaying();
    at('2027-02-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    const months = Array.from(
      { length: 15 },
      (_, index) =>
        `${2024 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`,
    );
    const inserted = [];
    for (const month of months) {
      const billId = await insertBill({
        churchId: CHURCH,
        month: parseCalendarDay({ value: month }),
        status: 'paid',
        totalCentavos: 9900,
        paidOn: parseCalendarDay({ value: '2027-03-05' }),
      });
      inserted.push(billId);
    }
    // The last by id waits longest: listed by id, the hanging reads of the
    // others would use up every run before it.
    const byId = inserted.toSorted();
    const longest = byId.at(-1) ?? '';
    for (const [index, billId] of byId.entries()) {
      const since =
        billId === longest ? '2027-03-05 09:00' : '2027-03-06 08:00';
      await db
        .update(bill)
        .set({ paymentConfirmedWaitsSince: new Date(saoPaulo(since)) })
        .where(eq(bill.id, billId));
      await db.insert(serviceInvoice).values({
        billId,
        provider: 'fake',
        state: 'authorised',
        origin: 'job',
        createdAt: new Date(saoPaulo(since)),
        sentAt: new Date(saoPaulo(since)),
        providerInvoiceId: `c1956000-0000-4000-8000-0000000000${String(index + 10)}`,
      });
    }
    invoices.reset();
    invoices.steer('read', () => {
      setTestClock({
        instant: addMilliseconds({ instant: now(), milliseconds: 10_000 }),
      });
      return Promise.reject(new TypeError('hung'));
    });

    await expect(notifyAt('2027-03-06 09:00')).rejects.toThrow(TypeError);
    // 120 seconds of 10 each, of 15 Bills.
    expect(invoices.inputsOf('read')).toHaveLength(12);
    expect(await messages()).toEqual(WITHOUT_LINK);
    // list-order: compared as one row
    expect(
      await db
        .select({ id: bill.id })
        .from(bill)
        .where(isNull(bill.paymentConfirmedWaitsSince)),
    ).toEqual([{ id: longest }]);
  });
});

// Each on connections of its own, held apart by a real lock.
describe('at the same moment', () => {
  it('two runs send one message', async () => {
    const { invoiceId } = await paidAndAuthorised();
    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [() => jobOf(JOB).run(), () => jobOf(JOB).run()],
    });
    expect(invoices.inputsOf('read').slice(-2)).toEqual([
      { invoiceId },
      { invoiceId },
    ]);
    expect(await messages()).toEqual(withLink(linkOf(invoiceId)));
  });

  it('a refund between reading the link and sending leaves no message', async () => {
    const { billId, chargeId } = await paidAndAuthorised();
    await deliver((await fake.refund({ chargeId })).eventId);
    invoices.reset();
    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [
        () => jobOf('billing.process-payment-events').run(),
        () => jobOf(JOB).run(),
      ],
    });
    expect(invoices.inputsOf('read')).toHaveLength(1);
    expect(await billStateOf(billId)).toMatchObject({ status: 'unpaid' });
    expect(await messages()).toEqual([]);
  });

  it.each([
    ['cancelled', "state = 'cancelled'"],
    [
      'another invoice',
      "provider_invoice_id = 'c1956000-0000-4000-8000-000000000099'",
    ],
  ])('an answer written between reading the link and sending (%s) sends no old link', async (_, change) => {
    const { billId } = await paidAndAuthorised();
    invoices.reset();
    await raceOnLock({
      // As the answer is written: under the Bill's lock.
      lock: {
        text: `WITH locked AS (SELECT id FROM bill WHERE id = $1 FOR UPDATE)
          UPDATE service_invoice SET ${change}
          FROM locked WHERE bill_id = locked.id`,
        values: [billId],
      },
      waitingFor: 'from "bill"%for update',
      racers: [() => jobOf(JOB).run()],
    });
    expect(invoices.inputsOf('read')).toHaveLength(1);
    expect(await messages()).toEqual([]);

    invoices.steer('read', async () => null);
    await notifyAt('2027-03-06 09:00');
    expect(await messages()).toEqual(WITHOUT_LINK);
  });
});
