import {
  bill,
  billingProfile,
  church,
  churchModule,
  debtReminder,
  graceTimeline,
  outboxMessage,
  runtimeConfiguration,
} from '@church/db';
import { m } from '@church/i18n/messages';
import {
  addCalendarDays,
  compareCalendarDays,
  parseCalendarDay,
  toDate,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  buildBillChurch,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import {
  CHURCH,
  chargesHarness,
  OWNER,
  SLUG,
} from '@/tests/test-support/charges-harness';
import {
  connect,
  raceOnChurchLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import { buildPerson } from '@/tests/test-support/church-modules';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import {
  buildPayments,
  chargesOf,
  PAYER_PROFILE,
  saveBillingProfile,
} from '@/tests/test-support/payments';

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

const FINANCE = `${SLUG}-finance`;
const ADMIN = `${SLUG}-admin`;
const JANUARY = '2027-01-01';
const GRACE_KINDS = ['bill_overdue', 'bill_reopened', 'debt_still_owed'];

const day = (value: string) => parseCalendarDay({ value });

// Billing's payment side alone: each job runs once, without the others.
const payments = buildPayments({
  provider: steerable.provider,
  errorReporter: reporter,
});
const jobNamed = (name: string) => {
  const job = payments.jobs.find((candidate) => candidate.name === name);
  if (!job) throw new Error(`No job ${name}`);
  return job;
};

/** One run of `billing.apply-grace` at São Paulo's wall clock. */
async function applyGraceAt(wallClock: string) {
  at(wallClock);
  await jobNamed('billing.apply-grace').run();
}

/** A payment event delivered and applied at that wall clock. */
async function learn(wallClock: string, eventId: string) {
  at(wallClock);
  expect((await deliver(eventId)).statusCode).toBe(200);
  await jobNamed('billing.process-payment-events').run();
}

const setGracePeriod = (value: unknown) =>
  db
    .insert(runtimeConfiguration)
    .values({ code: 'billing_grace_period_days', value })
    .onConflictDoUpdate({ target: runtimeConfiguration.code, set: { value } });

interface QueuedNotice {
  id: string;
  /** `bill_overdue first → charges-a-owner`, or `email last → address`. */
  line: string;
  data: Record<string, unknown>;
}

interface NotificationPayload {
  kind: string;
  to: { userId: string };
  data: Record<string, unknown>;
}

/** Every Grace Period notice queued so far, by kind, stage and addressee. */
async function graceNotices(): Promise<QueuedNotice[]> {
  // list-order: sorted below by what each row says, not by when it was queued
  const rows = await db
    .select({
      id: outboxMessage.id,
      kind: outboxMessage.kind,
      payload: outboxMessage.payload,
    })
    .from(outboxMessage);
  return rows
    .flatMap(({ id, kind, payload }) => {
      if (kind === 'billing.transactional') {
        const { to, notice, ...data } = payload as Record<string, unknown>;
        if (notice !== 'bill-overdue') return [];
        return [{ id, line: `email ${data.stage} → ${to}`, data }];
      }
      const notification = payload as NotificationPayload;
      if (!GRACE_KINDS.includes(notification.kind)) return [];
      const stage = notification.data.stage;
      const what = stage ? `${notification.kind} ${stage}` : notification.kind;
      return [
        {
          id,
          line: `${what} → ${notification.to.userId}`,
          data: notification.data,
        },
      ];
    })
    .toSorted((a, b) => a.line.localeCompare(b.line));
}

const lines = async () => (await graceNotices()).map(({ line }) => line);

/**
 * Runs `billing.apply-grace` on each day from `first` to `last` at each of
 * `times` (São Paulo), and answers the notices each day queued; a day that
 * queued none is left out.
 */
async function noticesDaily(
  first: string,
  last: string,
  times: readonly string[] = ['09:00', '18:00'],
): Promise<Record<string, string[]>> {
  const log: Record<string, string[]> = {};
  const seen = new Set((await graceNotices()).map(({ id }) => id));
  for (
    let current = day(first);
    compareCalendarDays({ left: current, right: day(last) }) <= 0;
    current = addCalendarDays({ day: current, days: 1 })
  ) {
    for (const time of times) await applyGraceAt(`${current} ${time}`);
    const fresh = (await graceNotices()).filter(({ id }) => !seen.has(id));
    for (const { id } of fresh) seen.add(id);
    if (fresh.length > 0) log[current] = fresh.map(({ line }) => line);
  }
  return log;
}

/** The Owner and Finance's bells of one notice, in graceNotices()' order. */
const toContacts = (what: string) =>
  [`${what} → ${OWNER}`, `${what} → ${FINANCE}`].toSorted();

/** The bells and the billing email's Transactional email of one overdue notice. */
const overdueToAll = (stage: string, email: string = PAYER_PROFILE.email) =>
  [
    ...toContacts(`bill_overdue ${stage}`),
    `email ${stage} → ${email}`,
  ].toSorted();

/** The Owner and Finance beside the Owner and Admin buildPaying makes. */
async function withFinance() {
  await buildPerson({ key: FINANCE, church: CHURCH, roles: ['finance'] });
}

/** January's Bill, due Sun 10/01, issued and charged on 01/01, its payer saved in December. */
async function chargedJanuary() {
  const charged = await chargedBillOf({
    month: JANUARY,
    payerSavedAt: '2026-12-20 10:00',
  });
  await withFinance();
  return charged;
}

/** Volunteer Scheduling turned off by request on Mon 01/02: nothing to lock. */
async function turnSchedulingOff() {
  await db
    .update(churchModule)
    .set({
      isOn: false,
      changedAt: toDate({ instant: saoPaulo('2027-02-01 00:00') }),
    })
    .where(eq(churchModule.churchId, CHURCH));
}

/**
 * February's Bill, due Wed 10/02, as issued and charged on 01/02 (only the Grace
 * job runs), to a Church whose Dados de cobrança were saved in January.
 */
async function chargedFebruary(chargedAt = '2027-02-01 00:07') {
  at('2027-01-20 10:00');
  await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
  return await insertDueBill({
    churchId: CHURCH,
    month: '2027-02-01',
    dueOn: '2027-02-10',
    chargedAt: saoPaulo(chargedAt),
  });
}

/** The debt reminder's emails this drain delivers; the fake sender keeps earlier tests' too. */
async function debtEmailTexts() {
  const before = app().emailSender.delivered.length;
  const drained = await app().root.outboxDrainer.drainOnce({ limit: 100 });
  expect(drained.failed).toBe(0);
  return app()
    .emailSender.delivered.slice(before)
    .filter(({ payload }) => payload.kind === 'billing.debt-still-owed')
    .map(({ request }) => request.text);
}

const getAs = (as: string, path: string) =>
  app().call({ as, church: CHURCH, method: 'GET', path });

const timelinesOf = (billId: string) =>
  db
    .select({
      startsOn: graceTimeline.startsOn,
      namedLockOn: graceTimeline.namedLockOn,
    })
    .from(graceTimeline)
    // list-order: one Bill, by start
    .where(eq(graceTimeline.billId, billId))
    .orderBy(graceTimeline.startsOn);

const debtRemindersOf = () =>
  db
    .select({ month: debtReminder.month })
    .from(debtReminder)
    // list-order: one Church, by month
    .where(eq(debtReminder.churchId, CHURCH))
    .orderBy(debtReminder.month);

beforeEach(async () => {
  await setGracePeriod(15);
});

describe('billing.apply-grace', () => {
  it('due Sun 10/01: first notice Thu 14/01, reminder Sun 17/01, last notice Fri 22/01 naming Mon 25/01, nothing else', async () => {
    const { billId } = await chargedJanuary();

    const log = await noticesDaily('2027-01-11', '2027-01-31');

    expect(log).toEqual({
      '2027-01-14': overdueToAll('first'),
      '2027-01-17': overdueToAll('reminder'),
      '2027-01-22': overdueToAll('last'),
    });
    expect(await lines()).not.toContainEqual(expect.stringContaining(ADMIN));
    const facts = {
      billId,
      month: JANUARY,
      amountCentavos: 9900,
      dueOn: '2027-01-10',
      nothingToLock: false,
      hasPayer: true,
      // The Church's identity, frozen when the notice is queued.
      churchLogoUrl: null,
      churchAccent: null,
    };
    const dataOf = async (line: string) =>
      (await graceNotices()).find((notice) => notice.line === line)?.data;
    expect(await dataOf(`bill_overdue first → ${OWNER}`)).toEqual({
      ...facts,
      stage: 'first',
      lockOn: null,
    });
    expect(await dataOf(`bill_overdue last → ${OWNER}`)).toEqual({
      ...facts,
      stage: 'last',
      lockOn: '2027-01-25',
    });
    expect(await dataOf(`email last → ${PAYER_PROFILE.email}`)).toEqual({
      ...facts,
      stage: 'last',
      lockOn: '2027-01-25',
    });
    expect(await timelinesOf(billId)).toEqual([
      {
        startsOn: new Date('2027-01-10T00:00:00.000Z'),
        namedLockOn: new Date('2027-01-25T00:00:00.000Z'),
      },
    ]);
  });

  it('holds each notice until 08:00 of its day: the same days and the same Lock date', async () => {
    const { billId } = await chargedJanuary();
    const beforeEight = ['00:00', '00:05', '03:00', '07:59'];

    for (const [noticeDay, stage] of [
      ['2027-01-14', 'first'],
      ['2027-01-17', 'reminder'],
      ['2027-01-22', 'last'],
    ] as const) {
      expect(await noticesDaily(noticeDay, noticeDay, beforeEight)).toEqual({});
      expect(
        await noticesDaily(noticeDay, noticeDay, ['08:00', '08:05', '23:59']),
      ).toEqual({ [noticeDay]: overdueToAll(stage) });
    }

    expect(await timelinesOf(billId)).toEqual([
      {
        startsOn: new Date('2027-01-10T00:00:00.000Z'),
        namedLockOn: new Date('2027-01-25T00:00:00.000Z'),
      },
    ]);
  });

  it('counts 08:00 in the Church’s own time zone, one hour behind', async () => {
    await chargedJanuary();
    await db
      .update(church)
      .set({ timezone: 'America/Manaus' })
      .where(eq(church.id, CHURCH));

    // São Paulo's wall clock: 08:59 there is 07:59 in Manaus.
    expect(await noticesDaily('2027-01-14', '2027-01-14', ['08:59'])).toEqual(
      {},
    );
    expect(await noticesDaily('2027-01-14', '2027-01-14', ['09:00'])).toEqual({
      '2027-01-14': overdueToAll('first'),
    });
  });

  it('a server down at 08:00 sends the last notice later that day, once, naming the same Lock date', async () => {
    const { billId } = await chargedJanuary();
    await noticesDaily('2027-01-14', '2027-01-17', ['08:00']);

    expect(
      await noticesDaily('2027-01-22', '2027-01-22', [
        '07:00',
        '21:40',
        '21:45',
      ]),
    ).toEqual({ '2027-01-22': overdueToAll('last') });
    expect((await timelinesOf(billId))[0]?.namedLockOn).toEqual(
      new Date('2027-01-25T00:00:00.000Z'),
    );
  });

  it('a Bill paid at 07:00 on a notice’s day gets none at 08:00', async () => {
    const { chargeId } = await chargedJanuary();
    expect(await noticesDaily('2027-01-14', '2027-01-14', ['06:59'])).toEqual(
      {},
    );
    await learn('2027-01-14 07:00', (await fake.confirm({ chargeId })).eventId);

    expect(await noticesDaily('2027-01-14', '2027-01-14', ['08:00'])).toEqual(
      {},
    );
  });

  it('holds the 1st’s debt reminder until 08:00 of the 1st', async () => {
    await buildPaying();
    await withFinance();
    await turnSchedulingOff();
    await chargedFebruary();
    await noticesDaily('2027-02-11', '2027-02-28', ['08:00']);

    expect(
      await noticesDaily('2027-03-01', '2027-03-01', ['00:00', '07:59']),
    ).toEqual({});
    expect(await debtRemindersOf()).toEqual([]);
    expect(
      await noticesDaily('2027-03-01', '2027-03-01', ['08:00', '12:00']),
    ).toEqual({ '2027-03-01': toContacts('debt_still_owed') });
  });

  it('says "se você já pagou, desconsidere" in the first notice, that Pix counts at once in the last, and, to the billing email alone, where its payment link is', async () => {
    await chargedJanuary();
    await noticesDaily('2027-01-14', '2027-01-22', ['09:00']);

    const drained = await app().root.outboxDrainer.drainOnce({ limit: 50 });
    expect(drained.failed).toBe(0);
    const textOf = (kind: string) =>
      app()
        .emailSender.delivered.filter(
          ({ payload }) =>
            payload.kind === kind && payload.to === PAYER_PROFILE.email,
        )
        .map(({ request }) => request.text);
    const [first, reminder, last] = textOf('billing.bill-overdue');
    expect(first).toContain(m.notification_bill_overdue_already_paid());
    expect(reminder).not.toContain(m.notification_bill_overdue_already_paid());
    expect(last).toContain(
      m.notification_bill_overdue_lock_on({ date: '25/01/2027' }),
    );
    expect(last).toContain(m.notification_bill_overdue_pix_counts());
    // Only the billing email says where its payment link is.
    const linkLine = m.email_bill_overdue_link_in_issued_email();
    for (const text of [first, reminder, last]) {
      expect(text).toContain(linkLine);
    }
    const membersTexts = app()
      .emailSender.delivered.filter(
        ({ payload }) =>
          payload.kind === 'billing.bill-overdue' &&
          payload.to !== PAYER_PROFILE.email,
      )
      .map(({ request }) => request.text);
    expect(membersTexts).toHaveLength(6);
    for (const text of membersTexts) {
      expect(text).not.toContain(linkLine);
    }
  });

  it('a holiday miss: due Sun 10/10, boleto paid Mon 11/10 and learnt Thu 14/10, gets the first notice on 14/10 and nothing after', async () => {
    await buildPaying();
    await withFinance();
    for (const month of ['2027-09-01', '2027-10-01']) {
      await setHighestCount({
        churchId: CHURCH,
        month: day(month),
        count: 212,
      });
    }
    at('2027-09-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await tick('2027-10-01 00:05');
    await tick('2027-10-01 00:07');
    const billId = await billIdOf('2027-10-01');
    const [stored] = await chargesOf(billId);
    if (!stored) throw new Error('October’s Bill was not charged');

    const beforeLearnt = await noticesDaily('2027-10-11', '2027-10-14', [
      '09:00',
    ]);
    const { eventId } = await fake.confirm({
      chargeId: stored.reference,
      paidOn: day('2027-10-11'),
    });
    await learn('2027-10-14 10:00', eventId);
    const afterLearnt = await noticesDaily('2027-10-14', '2027-10-31');

    expect(beforeLearnt).toEqual({ '2027-10-14': overdueToAll('first') });
    expect(afterLearnt).toEqual({});
    const billing = await getAs(OWNER, '/billing');
    expect(billing.json().currentBill.standing).toBe('paid');
  });

  it('with nothing to lock: notices without a Lock threat, none on Thu 25/02, the debt reminder on Mon 01/03', async () => {
    await buildPaying();
    await withFinance();
    await turnSchedulingOff();
    const billId = await chargedFebruary();

    const log = await noticesDaily('2027-02-11', '2027-03-02');

    const lastAll = overdueToAll('last');
    expect(log).toEqual({
      '2027-02-13': overdueToAll('first'),
      '2027-02-17': overdueToAll('reminder'),
      '2027-02-22': lastAll,
      '2027-03-01': toContacts('debt_still_owed'),
    });
    const notices = await graceNotices();
    for (const { line, data } of notices) {
      if (line.startsWith('debt_still_owed')) {
        expect(data).toEqual({
          month: '2027-03-01',
          amountCentavos: 9900,
          hasPayer: true,
          churchLogoUrl: null,
          churchAccent: null,
        });
      } else {
        expect(data).toMatchObject({
          billId,
          nothingToLock: true,
          lockOn: null,
        });
      }
    }
    expect(await debtRemindersOf()).toEqual([
      { month: new Date('2027-03-01T00:00:00.000Z') },
    ]);
    const texts = await debtEmailTexts();
    expect(texts).toHaveLength(2);
    for (const text of texts) {
      expect(text).toContain(m.notification_grace_nothing_to_lock());
      expect(text).not.toContain(m.notification_bill_issued_no_profile());
    }
  });

  it('no charge because of us: a payer’s Bill due Wed 10/02 first charged Fri 12/02 starts its Grace Period on 12/02', async () => {
    await buildPaying();
    await withFinance();
    const billId = await chargedFebruary('2027-02-12 09:00');

    const log = await noticesDaily('2027-02-11', '2027-03-02');

    // From 12/02: two business days to clear, 7 days, Lock 15 days on.
    expect(log).toEqual({
      '2027-02-17': overdueToAll('first'),
      '2027-02-19': overdueToAll('reminder'),
      '2027-02-24': overdueToAll('last'),
    });
    expect(await timelinesOf(billId)).toEqual([
      {
        startsOn: new Date('2027-02-12T00:00:00.000Z'),
        namedLockOn: new Date('2027-02-27T00:00:00.000Z'),
      },
    ]);
  });

  it('with nothing to lock and no payer: the debt reminder asks for the Dados de cobrança too', async () => {
    await buildPaying();
    await withFinance();
    await turnSchedulingOff();
    await insertDueBill({
      churchId: CHURCH,
      month: '2027-02-01',
      dueOn: '2027-02-10',
    });

    const log = await noticesDaily('2027-02-11', '2027-03-02');

    expect(log['2027-03-01']).toEqual(toContacts('debt_still_owed'));
    const debts = (await graceNotices()).filter(({ line }) =>
      line.startsWith('debt_still_owed'),
    );
    expect(debts.map(({ data }) => data)).toEqual([
      expect.objectContaining({ hasPayer: false }),
      expect.objectContaining({ hasPayer: false }),
    ]);
    const texts = await debtEmailTexts();
    expect(texts).toHaveLength(2);
    for (const text of texts) {
      expect(text).toContain(m.notification_grace_nothing_to_lock());
      expect(text).toContain(m.notification_bill_issued_no_profile());
    }
  });

  it('skips the debt reminder when the server is down for the whole 1st, and sends the next 1st’s', async () => {
    await buildPaying();
    await withFinance();
    await turnSchedulingOff();
    await chargedFebruary();
    await noticesDaily('2027-02-13', '2027-02-28', ['09:00']);

    const log = await noticesDaily('2027-03-02', '2027-04-01', ['09:00']);

    expect(log).toEqual({ '2027-04-01': toContacts('debt_still_owed') });
    expect(await debtRemindersOf()).toEqual([
      { month: new Date('2027-04-01T00:00:00.000Z') },
    ]);
  });

  it('sends no debt reminder on a 1st when another notice about the Bill goes out that day', async () => {
    await buildPaying();
    await withFinance();
    await turnSchedulingOff();
    await chargedFebruary();
    await noticesDaily('2027-02-13', '2027-02-13', ['09:00']);

    // Down from 14/02 to 01/03: the missed last notice goes on the 1st.
    const log = await noticesDaily('2027-03-01', '2027-03-02');

    expect(log).toEqual({
      '2027-03-01': overdueToAll('last'),
    });
    expect(await debtRemindersOf()).toEqual([]);
  });

  it('a whole refund learnt Wed 03/03 reopens January: one Bill reopened notice that day, reminder 10/03, last notice 15/03 naming 18/03', async () => {
    const { billId, chargeId } = await chargedJanuary();
    at('2027-01-08 10:00');
    await learn('2027-01-08 10:00', (await fake.confirm({ chargeId })).eventId);
    expect(await noticesDaily('2027-01-11', '2027-01-31', ['09:00'])).toEqual(
      {},
    );
    at('2027-03-03 10:00');
    await learn('2027-03-03 10:00', (await fake.refund({ chargeId })).eventId);

    const log = await noticesDaily('2027-03-03', '2027-03-20', ['12:00']);

    expect(log).toEqual({
      '2027-03-03': toContacts('bill_reopened'),
      '2027-03-10': overdueToAll('reminder'),
      '2027-03-15': overdueToAll('last'),
    });
    const lastNotice = (await graceNotices()).find(
      ({ line }) => line === `bill_overdue last → ${OWNER}`,
    );
    expect(lastNotice?.data).toMatchObject({ lockOn: '2027-03-18' });
    expect(await timelinesOf(billId)).toEqual([
      {
        startsOn: new Date('2027-03-03T00:00:00.000Z'),
        namedLockOn: new Date('2027-03-18T00:00:00.000Z'),
      },
    ]);
  });

  it.each([
    {
      what: 'still unpaid, gets its Bill reopened notice on Mon 18/01',
      paidAgain: false,
    },
    { what: 'paid again the same day, gets nothing more', paidAgain: true },
  ])('reminded Sun 17/01, then paid and refunded that day: no second notice that day; $what (#1918)', async ({
    paidAgain,
  }) => {
    const { billId, chargeId } = await chargedJanuary();
    expect(await noticesDaily('2027-01-11', '2027-01-17', ['09:00'])).toEqual({
      '2027-01-14': overdueToAll('first'),
      '2027-01-17': overdueToAll('reminder'),
    });
    await learn('2027-01-17 10:00', (await fake.confirm({ chargeId })).eventId);
    await learn('2027-01-17 11:00', (await fake.refund({ chargeId })).eventId);

    expect(await noticesDaily('2027-01-17', '2027-01-17', ['12:00'])).toEqual(
      {},
    );
    if (paidAgain) {
      await db.update(bill).set({ status: 'paid' }).where(eq(bill.id, billId));
    }

    expect(await noticesDaily('2027-01-18', '2027-01-19')).toEqual(
      paidAgain ? {} : { '2027-01-18': toContacts('bill_reopened') },
    );
  });

  it('with a Grace Period of 20: last notice Wed 27/01 naming Sat 30/01, which stays when it is set back to 15', async () => {
    await setGracePeriod(20);
    await chargedJanuary();

    const log = await noticesDaily('2027-01-11', '2027-01-27', ['09:00']);
    expect(log).toEqual({
      '2027-01-14': overdueToAll('first'),
      '2027-01-17': overdueToAll('reminder'),
      '2027-01-27': overdueToAll('last'),
    });
    expect(
      (await graceNotices()).find(
        ({ line }) => line === `bill_overdue last → ${OWNER}`,
      )?.data,
    ).toMatchObject({ lockOn: '2027-01-30' });
    await app().root.outboxDrainer.drainOnce({ limit: 50 });

    await setGracePeriod(15);
    expect(await noticesDaily('2027-01-28', '2027-01-29')).toEqual({});
    at('2027-01-29 10:00');
    expect(
      (await getAs(OWNER, '/billing/standing')).json().overdueBills,
    ).toEqual([expect.objectContaining({ lockOn: '2027-01-30' })]);
  });

  it('with the Grace Period set from 20 to 15 before the last notice: last notice Fri 22/01 naming Mon 25/01', async () => {
    await setGracePeriod(20);
    await chargedJanuary();
    await noticesDaily('2027-01-11', '2027-01-21', ['09:00']);

    await setGracePeriod(15);
    const log = await noticesDaily('2027-01-22', '2027-01-22', ['09:00']);

    expect(log).toEqual({ '2027-01-22': overdueToAll('last') });
    expect(
      (await graceNotices()).find(
        ({ line }) => line === `bill_overdue last → ${OWNER}`,
      )?.data,
    ).toMatchObject({ lockOn: '2027-01-25' });
  });

  it('server down Thu 21/01 to Sat 23/01 10:00: the last notice goes Sat 23/01 naming Tue 26/01, as getBillingStanding shows', async () => {
    await chargedJanuary();
    await noticesDaily('2027-01-11', '2027-01-20', ['09:00']);

    await applyGraceAt('2027-01-23 10:00');

    expect(await lines()).toEqual(
      [
        ...overdueToAll('first'),
        ...overdueToAll('reminder'),
        ...overdueToAll('last'),
      ].toSorted(),
    );
    expect(
      (await graceNotices()).find(
        ({ line }) => line === `bill_overdue last → ${OWNER}`,
      )?.data,
    ).toMatchObject({ lockOn: '2027-01-26' });
    expect(
      (await getAs(OWNER, '/billing/standing')).json().overdueBills,
    ).toEqual([expect.objectContaining({ lockOn: '2027-01-26' })]);
  });

  it('an outage from Sat 16/01 to Sat 23/01 sends only the last notice, naming Tue 26/01, and no reminder', async () => {
    await chargedJanuary();
    await noticesDaily('2027-01-11', '2027-01-15', ['09:00']);

    const log = await noticesDaily('2027-01-23', '2027-01-27');

    expect(log).toEqual({ '2027-01-23': overdueToAll('last') });
    expect(await lines()).not.toContainEqual(
      expect.stringContaining('reminder'),
    );
    expect(
      (await graceNotices()).find(
        ({ line }) => line === `bill_overdue last → ${OWNER}`,
      )?.data,
    ).toMatchObject({ lockOn: '2027-01-26' });
  });

  it('with no payer: the first case’s dates, each notice asking for the Dados de cobrança, and no billing email', async () => {
    await buildPaying();
    await withFinance();
    await tick('2027-01-01 00:05');

    const log = await noticesDaily('2027-01-11', '2027-01-31', ['09:00']);

    expect(log).toEqual({
      '2027-01-14': toContacts('bill_overdue first'),
      '2027-01-17': toContacts('bill_overdue reminder'),
      '2027-01-22': toContacts('bill_overdue last'),
    });
    for (const { data } of await graceNotices()) {
      expect(data).toMatchObject({ hasPayer: false });
    }
  });

  it('skips the first notice when a failed attempt was told since the timeline start, and sends the reminder', async () => {
    const { billId } = await chargedJanuary();
    at('2027-01-10 09:00');
    await new DrizzleUnitOfWork({ db }).run((tx) =>
      payments.moneyNotices.tellPaymentAttemptFailed({
        billId,
        attemptedOn: day('2027-01-10'),
        nextAttemptOn: null,
        paymentUrl: null,
        tx,
      }),
    );

    const log = await noticesDaily('2027-01-11', '2027-01-17');

    expect(log).toEqual({ '2027-01-17': overdueToAll('reminder') });
  });

  it('sends one notice when two runs overlap on the Church’s lock', async () => {
    await chargedJanuary();
    at('2027-01-14 09:00');
    const job = jobNamed('billing.apply-grace');

    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [() => job.run(), () => job.run()],
    });

    expect(await lines()).toEqual(overdueToAll('first'));
  });

  it('skips a Bill paid while the run waited for its lock: no notice and no timeline record', async () => {
    const { billId } = await chargedJanuary();
    at('2027-01-14 09:00');
    const holder = await connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM bill WHERE id = $1 FOR UPDATE', [
        billId,
      ]);
      const running = jobNamed('billing.apply-grace').run();
      await waitForWaiters({ holder, count: 1, query: 'from "bill"' });
      await holder.query("UPDATE bill SET status = 'paid' WHERE id = $1", [
        billId,
      ]);
      await holder.query('COMMIT');
      await running;
    } finally {
      await holder.end();
    }

    expect(await lines()).toEqual([]);
    expect(await timelinesOf(billId)).toEqual([]);
  });

  it('skips, without an error, a Bill whose Church was deleted and a forgiven one', async () => {
    await buildPaying();
    await withFinance();
    await turnSchedulingOff();
    const forgiven = await insertDueBill({
      churchId: CHURCH,
      month: JANUARY,
      dueOn: '2027-01-10',
      status: 'forgiven',
    });
    const OTHER = 'c5555555-1808-4555-8555-555555555555';
    await buildBillChurch({
      id: OTHER,
      slug: 'grace-other',
      trialStartDay: day('2026-01-01'),
    });
    const orphan = await insertDueBill({
      churchId: OTHER,
      month: JANUARY,
      dueOn: '2027-01-10',
      chargedAt: saoPaulo('2027-01-01 00:07'),
    });
    await db.update(bill).set({ churchId: null }).where(eq(bill.id, orphan));

    for (const wallClock of [
      '2027-01-14 09:00',
      '2027-01-17 09:00',
      '2027-01-22 09:00',
      '2027-01-26 09:00',
      '2027-02-01 09:00',
    ]) {
      await expect(applyGraceAt(wallClock)).resolves.toBeUndefined();
    }

    expect(await lines()).toEqual([]);
    expect(await timelinesOf(forgiven)).toEqual([]);
    expect(await timelinesOf(orphan)).toEqual([]);
    expect(await debtRemindersOf()).toEqual([]);
  });

  it.each([
    ['the Owner', OWNER],
    ['a Finance member', FINANCE],
  ])('skips the billing email when it is %s’s address, in any case', async (_, key) => {
    await buildPaying();
    await withFinance();
    at('2026-12-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await db
      .update(billingProfile)
      .set({ email: `${key}@MODULES.test` })
      .where(eq(billingProfile.churchId, CHURCH));
    await tick('2027-01-01 00:05');
    await tick('2027-01-01 00:07');

    const log = await noticesDaily('2027-01-14', '2027-01-14');

    expect(log).toEqual({ '2027-01-14': toContacts('bill_overdue first') });
  });
});

/** What the Owner reads on a day: the badge, the standing, the Locks and the turn-on refusal. */
interface Reads {
  badge: string;
  standing: unknown;
  moduleLocks: unknown;
  turnOnBlocked: boolean;
}

describe('a Church that pays on time sees nothing new', () => {
  async function readsOn(wallClock: string): Promise<Reads> {
    at(wallClock);
    const [billing, standing, capabilities, modules] = await Promise.all([
      getAs(OWNER, '/billing'),
      getAs(OWNER, '/billing/standing'),
      getAs(OWNER, '/caller-capabilities'),
      getAs(OWNER, '/church-settings/modules'),
    ]);
    return {
      badge: billing.json().currentBill.standing,
      standing: standing.json(),
      moduleLocks: capabilities.json().moduleLocks,
      turnOnBlocked: modules.json().turnOnBlocked,
    };
  }

  const untouched = (badge: string) => ({
    badge,
    standing: {
      overdueBills: [],
      nothingToLock: false,
      lockedModulesOffOn: null,
    },
    moduleLocks: [{ module: 'scheduling', locked: false, lockWaiting: false }],
    turnOnBlocked: false,
  });

  it('a boleto paid Mon 11/01 and learnt Wed 13/01: never Vencida, no notice', async () => {
    const { chargeId } = await chargedJanuary();

    const seen: Reads[] = [];
    for (const date of ['2027-01-11', '2027-01-12', '2027-01-13']) {
      await applyGraceAt(`${date} 09:00`);
      seen.push(await readsOn(`${date} 09:30`));
    }
    // What simulate-payment --paid-on 2027-01-11 does, run on 13/01.
    const { eventId } = await fake.confirm({
      chargeId,
      paidOn: day('2027-01-11'),
    });
    await learn('2027-01-13 10:00', eventId);
    seen.push(await readsOn('2027-01-13 10:30'));
    const later = await noticesDaily('2027-01-13', '2027-01-31');

    expect(seen).toEqual([
      untouched('open'),
      untouched('open'),
      untouched('open'),
      untouched('paid'),
    ]);
    expect(later).toEqual({});
    expect(await lines()).toEqual([]);
  });

  it('paid by Pix on the due day: never Vencida, no notice', async () => {
    const { chargeId } = await chargedJanuary();

    at('2027-01-10 10:00');
    const { eventId } = await fake.confirm({
      chargeId,
      paidOn: day('2027-01-10'),
    });
    await learn('2027-01-10 10:00', eventId);
    const seen: Reads[] = [];
    for (const wallClock of [
      '2027-01-10 10:30',
      '2027-01-11 09:30',
      '2027-01-14 09:30',
    ]) {
      seen.push(await readsOn(wallClock));
    }
    const later = await noticesDaily('2027-01-10', '2027-01-31');

    expect(seen).toEqual([
      untouched('paid'),
      untouched('paid'),
      untouched('paid'),
    ]);
    expect(later).toEqual({});
    expect(await lines()).toEqual([]);
  });
});
