import { readFileSync } from 'node:fs';
import {
  accessGrant,
  bill,
  churchModule,
  debtReminder,
  graceTimeline,
  notification,
  outboxMessage,
} from '@church/db';
import { m } from '@church/i18n/messages';
import { parseCalendarDay } from '@lunalabs/time';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import {
  BILL_MONTH_TAG,
  BillPriceMissingError,
} from '@/modules/billing/domain/errors/bill-price-missing-error';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { runOperatorCommand } from '@/scripts/operator';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  ADMIN,
  AUTOMATIC_OFF_BELLS,
  buildServedBlock,
  buildVigil,
  dateAt,
  FINANCE,
  isWaitingLastNotice,
  LOCK_BELLS,
  lockedSince,
  lockHarness,
  lockLines,
  lockNotices,
  NOTICE_DAYS,
  OFF,
  REQUESTED_OFF_BELLS,
  schedulingState,
  setGracePeriod,
  UNLOCK_BELLS,
  UNLOCKED_ON,
} from '@/tests/test-support/billing-lock';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import {
  billedMonthsOf,
  billFor,
  buildBillChurch,
  dropPrice,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { CHURCH, OWNER } from '@/tests/test-support/charges-harness';
import { buildPerson, moduleCalls } from '@/tests/test-support/church-modules';
import { operatorBilling } from '@/tests/test-support/operator-billing';
import {
  chargesOf,
  hintsStored,
  PAYER_PROFILE,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import { buildPrice, LAUNCHED_AT } from '@/tests/test-support/price-table';

// Every amount is worked by hand from the Church's 212 members (151–500,
// R$ 99 a month at launch) before the code ran:
// - a whole month of Volunteer Scheduling: 99 × 100 = 9900 centavos;
// - O3's line 05/01–24/01: 99 × 20 / 31 = 63,870… → 6387 centavos;
// - February on March's Bill: 99,00 + 99,00 = 198,00 → 19800 centavos.

const {
  fake,
  reporter,
  app,
  at,
  tick,
  tickUndelivered,
  buildPaying,
  billIdOf,
  deliver,
  ticks,
  learn,
  withFinance,
  chargedJanuary,
  chargedJanuaryFrom16th,
} = lockHarness();

const SECOND_CHURCH = 'c5555555-1809-4555-8555-555555555555';
const SECOND_SLUG = 'charges-b';

const day = (value: string) => parseCalendarDay({ value });
const { change, turn, cancel } = moduleCalls(app);

/** The emails a drain delivers of one kind; the fake sender keeps earlier tests' too. */
async function emailTexts(kind: string) {
  const before = app().emailSender.delivered.length;
  const drained = await app().root.outboxDrainer.drainOnce({ limit: 100 });
  expect(drained.failed).toBe(0);
  return app()
    .emailSender.delivered.slice(before)
    .filter(({ payload }) => payload.kind === kind)
    .map(({ request }) => request.text);
}

const lockAskedOf = async (billId: string) =>
  (
    await db
      .select({ lockAskedAt: graceTimeline.lockAskedAt })
      .from(graceTimeline)
      // list-order: one Bill, by start
      .where(eq(graceTimeline.billId, billId))
      .orderBy(graceTimeline.startsOn)
  ).map(({ lockAskedAt }) => lockAskedAt);

/** The second Church's Bill of `month`. */
async function secondBillOf(month: string) {
  // list-order: a lookup by the unique (church, month)
  const [row] = await db
    .select({ id: bill.id })
    .from(bill)
    .where(
      and(eq(bill.churchId, SECOND_CHURCH), eq(bill.month, new Date(month))),
    );
  if (!row) throw new Error(`No Bill of ${month}`);
  return row.id;
}

const debtRemindersOf = () =>
  db
    .select({ month: debtReminder.month })
    .from(debtReminder)
    // list-order: one Church, by month
    .where(eq(debtReminder.churchId, CHURCH))
    .orderBy(debtReminder.month);

/**
 * O3's setup through the app: December paid, Scheduling off by request on
 * 01/01 (January's Bill has nothing to bill), on again Tue 05/01, December
 * fully refunded and reopened Sun 10/01, locked Mon 25/01. The hooks run
 * before January's issue and right after it.
 */
async function lockedAfterO3({
  beforeJanuary = async () => {},
  afterJanuary = async () => {},
}: {
  beforeJanuary?: () => Promise<void>;
  afterJanuary?: () => Promise<void>;
} = {}) {
  await buildPaying();
  await withFinance();
  at('2026-11-20 10:00');
  await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
  await ticks('2026-12-01 00:05', '2026-12-01 00:07');
  const decemberBillId = await billIdOf('2026-12-01');
  const [decemberCharge] = await chargesOf(decemberBillId);
  if (!decemberCharge) throw new Error('December was not charged');
  const paid = await fake.confirm({
    chargeId: decemberCharge.reference,
    paidOn: day('2026-12-08'),
  });
  await learn('2026-12-08 10:00', paid.eventId);
  at('2026-12-20 10:00');
  const off = await turn({ as: OWNER, church: CHURCH, isOn: false });
  expect(off.statusCode).toBe(200);

  await beforeJanuary();
  // The January Bill, issued first while Scheduling is still on, has nothing to bill.
  await ticks('2027-01-01 00:00', '2027-01-01 00:05');
  expect((await schedulingState()).isOn).toBe(false);
  expect(await billFor(CHURCH, day('2027-01-01'))).toMatchObject({
    status: 'nothing-to-pay',
    totalCentavos: 0,
    lines: [],
  });
  expect(await billedMonthsOf(CHURCH)).toContainEqual({
    month: '2027-01-01',
    hasBill: true,
  });
  await afterJanuary();

  at('2027-01-05 10:00');
  const on = await change({
    as: OWNER,
    church: CHURCH,
    changes: [{ module: 'scheduling', isOn: true }],
  });
  expect(on.statusCode).toBe(200);

  const refund = await fake.refund({ chargeId: decemberCharge.reference });
  await learn('2027-01-10 10:00', refund.eventId);
  await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
  expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
  return { decemberBillId };
}

describe('the Billing Lock (spec #1552, 2027, America/Sao_Paulo)', () => {
  it('due Sun 10/01, no block running: asked and applied Mon 25/01 00:00, one Lock bell + email, the manager’s bell without money words', async () => {
    const { billId } = await chargedJanuary();
    await ticks(...NOTICE_DAYS, '2027-01-24 23:59');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);

    await tick('2027-01-25 00:00');

    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
    expect(await lockAskedOf(billId)).toEqual([dateAt('2027-01-25 00:00')]);
    const notices = await lockNotices();
    expect(notices.map(({ line }) => line)).toEqual(LOCK_BELLS);
    const lockedAt = saoPaulo('2027-01-25 00:00');
    for (const { line, data } of notices) {
      const audience = line.includes('manager') ? 'manager' : 'billing';
      const facts = { lockedAt, churchTimezone: 'America/Sao_Paulo' };
      expect(data).toMatchObject(
        line.startsWith('billing_lock_applied_email')
          ? facts
          : { ...facts, audience },
      );
      expect(data).not.toHaveProperty('amountCentavos');
      expect(data).not.toHaveProperty('priceReais');
    }
    const texts = await emailTexts('billing.lock-applied');
    expect(texts).toHaveLength(2);
    for (const text of texts) {
      expect(text).toContain(m.notification_billing_lock_applied_title());
      expect(text).toContain(`/app/billing?church=${CHURCH}`);
    }

    // Asked once per timeline: later runs ask nothing and tell nobody again.
    await ticks('2027-01-26 09:00', '2027-01-27 09:00');
    expect(await lockAskedOf(billId)).toEqual([dateAt('2027-01-25 00:00')]);
    expect(await lockLines()).toEqual(LOCK_BELLS);
  });

  it('the Lock and unlock bells go only to who may still get them at delivery (#1913)', async () => {
    const { chargeId } = await chargedJanuary();
    const both = `${FINANCE}-and-admin`;
    await buildPerson({
      key: both,
      church: CHURCH,
      roles: ['finance', 'admin'],
    });
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    const loseFinance = (userId: string) =>
      db
        .delete(accessGrant)
        .where(
          and(eq(accessGrant.userId, userId), eq(accessGrant.role, 'finance')),
        );
    const paid = await fake.confirm({ chargeId, paidOn: day('2027-01-22') });
    await learn('2027-01-26 10:00', paid.eventId);
    await loseFinance(FINANCE);
    await loseFinance(both);

    const drained = await app().root.outboxDrainer.drainOnce({ limit: 100 });

    expect(drained.failed).toBe(0);
    const bells = await db
      .select({
        kind: notification.kind,
        userId: notification.userId,
        data: notification.data,
      })
      .from(notification)
      .where(
        inArray(notification.kind, [
          'billing_lock_applied',
          'billing_unlocked',
        ]),
      )
      // list-order: sorted below by what each bell says
      .orderBy(notification.id);
    const lines = bells.map(
      ({ kind, userId, data }) =>
        `${[kind, data.audience].filter(Boolean).join(' ')} → ${userId}`,
    );
    expect(lines.toSorted()).toEqual(
      [
        `billing_lock_applied billing → ${OWNER}`,
        `billing_lock_applied manager → ${ADMIN}`,
        `billing_lock_applied manager → ${both}`,
        `billing_unlocked → ${OWNER}`,
      ].toSorted(),
    );
  });

  it('a last notice sent late, Sat 23/01, moves the Lock to Tue 26/01: nothing is asked on 25/01', async () => {
    const { billId } = await chargedJanuary();
    await ticks('2027-01-14 09:00', '2027-01-17 09:00', '2027-01-23 10:00');

    await tick('2027-01-25 09:00');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockAskedOf(billId)).toEqual([null]);

    await tick('2027-01-26 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-01-26 00:00'));
    expect(await lockAskedOf(billId)).toEqual([dateAt('2027-01-26 00:00')]);
  });

  it('with nothing to lock: no Lock asked, none recorded, nobody told', async () => {
    const { billId } = await chargedJanuary();
    await db
      .update(churchModule)
      .set({ isOn: false, changedAt: dateAt('2027-01-02 00:00') })
      .where(eq(churchModule.churchId, CHURCH));

    await ticks(...NOTICE_DAYS, '2027-01-25 00:00', '2027-01-26 09:00');

    expect(await schedulingState()).toEqual(OFF);
    expect(await lockAskedOf(billId)).toEqual([null]);
    expect(await lockLines()).toEqual([]);
  });

  it('two Bills overdue: March (issued late Mon 15/03, due Wed 24/03) holds the Lock after April is paid, and its payment unlocks at once', async () => {
    await buildPaying();
    await withFinance();
    at('2027-02-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    // Our server is down from Mon 01/03 to Mon 15/03.
    await ticks('2027-03-15 00:05', '2027-03-15 00:07');
    expect(await billFor(CHURCH, day('2027-03-01'))).toMatchObject({
      dueOn: '2027-03-24',
      totalCentavos: 9900,
    });
    const [marchCharge] = await chargesOf(await billIdOf('2027-03-01'));
    for (let date = 25; date <= 31; date += 1) {
      await tick(`2027-03-${date} 09:00`);
    }

    // On 01/04 March is overdue but not locked: April is issued in full, nothing turns off.
    await ticks('2027-04-01 00:00', '2027-04-01 00:07');
    expect(await billFor(CHURCH, day('2027-04-01'))).toMatchObject({
      dueOn: '2027-04-10',
      totalCentavos: 9900,
    });
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    const [aprilCharge] = await chargesOf(await billIdOf('2027-04-01'));
    if (!marchCharge || !aprilCharge) throw new Error('Not charged');
    await ticks('2027-04-02 09:00', '2027-04-05 09:00', '2027-04-06 09:00');

    // April paid Wed 07/04: March still overdue, nothing unlocks or is told.
    const april = await fake.confirm({
      chargeId: aprilCharge.reference,
      paidOn: day('2027-04-07'),
    });
    await learn('2027-04-07 10:00', april.eventId);
    expect(await lockLines()).toEqual([]);

    await tick('2027-04-08 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-04-08 00:00'));
    expect(await lockLines()).toEqual(LOCK_BELLS);

    // March paid Fri 09/04: unlocked at once.
    const march = await fake.confirm({
      chargeId: marchCharge.reference,
      paidOn: day('2027-04-09'),
    });
    await learn('2027-04-09 10:00', march.eventId);
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
  });

  it('a boleto paid Fri 22/01 and learnt Tue 26/01: locked Mon 25/01, unlocked Tue 26/01 with the unlock bell', async () => {
    const { chargeId } = await chargedJanuary();
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));

    const paid = await fake.confirm({ chargeId, paidOn: day('2027-01-22') });
    await learn('2027-01-26 10:00', paid.eventId);

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    const notices = await lockNotices();
    expect(notices.map(({ line }) => line)).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
    for (const { line, data } of notices) {
      if (!line.startsWith('billing_unlocked')) continue;
      expect(data).toMatchObject({ unlockedAt: saoPaulo('2027-01-26 10:00') });
      expect(data).not.toHaveProperty('amountCentavos');
    }
  });

  it('D+15 and the next Bill: no line and no Bill for February, off at 01:30 after the vigil, no debt reminder on 01/02, the first on Mon 01/03', async () => {
    await chargedJanuary();
    await buildVigil();
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00', '2027-01-31 09:00');

    await tick('2027-02-01 00:00');

    expect(await billFor(CHURCH, day('2027-02-01'))).toBeUndefined();
    expect(await billedMonthsOf(CHURCH)).toContainEqual({
      month: '2027-02-01',
      hasBill: false,
    });
    expect(await schedulingState()).toEqual({
      ...lockedSince('2027-01-25 00:00'),
      offRequestedAt: dateAt('2027-02-01 00:00'),
      offKind: 'automatic',
    });

    await tick('2027-02-01 01:29');
    expect((await schedulingState()).isOn).toBe(true);
    // Still waiting for the vigil: they are turned off today, not on 01/03 (#1912).
    const { lockedModulesOffOn } = await buildBillingStanding().getStanding({
      churchId: ChurchId.from(CHURCH),
      logError: () => {},
    });
    expect(lockedModulesOffOn).toBe('2027-02-01');
    await tick('2027-02-01 01:30');
    expect(await schedulingState()).toEqual(OFF);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...AUTOMATIC_OFF_BELLS].toSorted(),
    );
    for (const { line, data } of await lockNotices()) {
      if (line.startsWith('module_turned_off manager')) {
        expect(data).not.toHaveProperty('priceReais');
      }
    }
    const texts = await emailTexts('billing.module-turned-off-automatically');
    expect(texts).toHaveLength(2);
    for (const text of texts) {
      expect(text).toContain(
        m.notification_module_turned_off_automatically_pay(),
      );
    }

    // The turn-off day: its notice is the day's one message.
    await ticks('2027-02-01 09:00', '2027-02-01 18:00');
    expect(await debtRemindersOf()).toEqual([]);
    await ticks('2027-03-01 00:00', '2027-03-01 09:00');
    expect(await debtRemindersOf()).toEqual([
      { month: new Date('2027-03-01T00:00:00.000Z') },
    ]);
    expect(await billFor(CHURCH, day('2027-03-01'))).toBeUndefined();
  });

  it('O3 through the app: off on 01/01 by request, on again Tue 05/01, the reopened December locks Mon 25/01, and February has one line 05/01–24/01 of R$ 63,87', async () => {
    await lockedAfterO3();

    await ticks('2027-02-01 00:00', '2027-02-01 00:01');

    expect(await schedulingState()).toEqual(OFF);
    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      memberRange: 2,
      totalCentavos: 6387,
      lines: [
        {
          module: 'scheduling',
          firstDay: '2027-01-05',
          lastDay: '2027-01-24',
          days: 20,
          unitPriceReais: 99,
          amountCentavos: 6387,
        },
      ],
    });
  });

  it('a Lock waiting over the 1st: asked Sun 31/01 21:45 during the vigil, February counts it as locked, and both apply at 01:30 with the automatic turn-off’s bell only', async () => {
    await chargedJanuaryFrom16th();
    await buildVigil();
    for (let date = 17; date <= 29; date += 1) {
      await tick(`2027-01-${date} 09:00`);
    }

    // Our server is down from Sat 30/01 to Sun 31/01 21:45.
    await tick('2027-01-31 21:45');
    expect(await schedulingState()).toEqual({
      ...UNLOCKED_ON,
      lockRequestedAt: dateAt('2027-01-31 21:45'),
    });
    const [waiting] = await db
      .select({ lockLatestAt: churchModule.lockLatestAt })
      .from(churchModule)
      .where(
        and(
          eq(churchModule.churchId, CHURCH),
          eq(churchModule.module, 'scheduling'),
        ),
      );
    expect(waiting?.lockLatestAt).toEqual(dateAt('2027-02-01 21:45'));

    // January covered every January day, so O3 adds no line: no Bill.
    await tick('2027-02-01 00:00');
    expect(await billFor(CHURCH, day('2027-02-01'))).toBeUndefined();
    expect(await schedulingState()).toMatchObject({
      isOn: true,
      lockedSince: null,
      offKind: 'automatic',
    });

    await tick('2027-02-01 01:30');
    expect(await schedulingState()).toEqual(OFF);
    expect(await lockLines()).toEqual(AUTOMATIC_OFF_BELLS);
  });

  it('a refund learnt Wed 03/03 reopens January: a new timeline, the Lock Thu 18/03, and still locked on Thu 01/04 it turns off with no April Bill', async () => {
    const { billId, chargeId } = await chargedJanuary();
    const paid = await fake.confirm({ chargeId, paidOn: day('2027-01-08') });
    await learn('2027-01-08 10:00', paid.eventId);
    // February and March are paid as they come, March before the refund is learnt.
    for (const [month, paidOn] of [
      ['2027-02-01', '2027-02-05'],
      ['2027-03-01', '2027-03-02'],
    ] as const) {
      await ticks(`${month} 00:05`, `${month} 00:07`);
      const [charge] = await chargesOf(await billIdOf(month));
      if (!charge) throw new Error(`${month} was not charged`);
      const event = await fake.confirm({
        chargeId: charge.reference,
        paidOn: day(paidOn),
      });
      await learn(`${paidOn} 10:00`, event.eventId);
    }
    const refund = await fake.refund({ chargeId });
    await learn('2027-03-03 10:00', refund.eventId);
    await ticks('2027-03-10 12:00', '2027-03-15 12:00', '2027-03-17 23:59');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);

    await tick('2027-03-18 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-03-18 00:00'));
    expect(await lockAskedOf(billId)).toEqual([dateAt('2027-03-18 00:00')]);

    await ticks('2027-04-01 00:00', '2027-04-01 00:01');
    expect(await billFor(CHURCH, day('2027-04-01'))).toBeUndefined();
    expect(await schedulingState()).toEqual(OFF);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...AUTOMATIC_OFF_BELLS].toSorted(),
    );
  });

  it('with a Grace Period of 20 and our server down Fri 29/01 → Tue 02/02: February is issued in full and stands, the Lock applies Tue 02/02, off Mon 01/03', async () => {
    await setGracePeriod(20);
    await chargedJanuary();
    await ticks('2027-01-14 09:00', '2027-01-17 09:00', '2027-01-27 09:00');

    await ticks('2027-02-02 09:00', '2027-02-02 09:01');

    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      totalCentavos: 9900,
      lines: [
        expect.objectContaining({
          kind: 'full',
          firstDay: '2027-02-01',
          lastDay: '2027-02-28',
          amountCentavos: 9900,
        }),
      ],
    });
    expect(await schedulingState()).toEqual(lockedSince('2027-02-02 09:00'));

    await ticks('2027-03-01 00:00', '2027-03-01 00:01');
    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      totalCentavos: 9900,
    });
    expect(await billFor(CHURCH, day('2027-03-01'))).toBeUndefined();
    expect(await schedulingState()).toEqual(OFF);
  });

  it('paid while the Lock waits for a running block: the waiting Lock is dropped, no Lock bell and no unlock bell', async () => {
    const { chargeId } = await chargedJanuary();
    await buildServedBlock({
      start: '2027-01-24 23:00',
      end: '2027-01-25 02:00',
      servedMinutes: 0,
    });
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    expect(await schedulingState()).toEqual({
      ...UNLOCKED_ON,
      lockRequestedAt: dateAt('2027-01-25 00:00'),
    });

    const paid = await fake.confirm({ chargeId, paidOn: day('2027-01-25') });
    await learn('2027-01-25 01:00', paid.eventId);
    await tick('2027-01-25 02:00');

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual([]);
  });

  it('paid Mon 01/02 00:30 during the automatic turn-off’s wait: cancelled and unlocked, and March charges February in full, R$ 198,00', async () => {
    const { chargeId } = await chargedJanuary();
    await buildVigil();
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00', '2027-02-01 00:00');
    expect((await schedulingState()).offKind).toBe('automatic');

    const paid = await fake.confirm({ chargeId, paidOn: day('2027-02-01') });
    await learn('2027-02-01 00:30', paid.eventId);
    await ticks('2027-02-01 01:30', '2027-03-01 00:00');

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
    expect(await billFor(CHURCH, day('2027-03-01'))).toMatchObject({
      totalCentavos: 19800,
      lines: [
        expect.objectContaining({
          firstDay: '2027-02-01',
          lastDay: '2027-02-28',
          amountCentavos: 9900,
        }),
        expect.objectContaining({
          firstDay: '2027-03-01',
          lastDay: '2027-03-31',
          amountCentavos: 9900,
        }),
      ],
    });
  });

  it('locked Mon 25/01 with a requested month-end turn-off: off once on 01/02 with the requested turn-off’s bell only, and the first debt reminder on Mon 01/03', async () => {
    await chargedJanuary();
    at('2027-01-20 10:00');
    const off = await turn({ as: OWNER, church: CHURCH, isOn: false });
    expect(off.statusCode).toBe(200);
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    expect(await schedulingState()).toMatchObject({
      isOn: true,
      lockedSince: dateAt('2027-01-25 00:00'),
      offKind: 'requested',
    });

    await ticks('2027-02-01 00:00', '2027-02-01 00:01', '2027-02-01 09:00');

    expect(await schedulingState()).toEqual(OFF);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...REQUESTED_OFF_BELLS].toSorted(),
    );
    expect(await debtRemindersOf()).toEqual([]);
    await ticks('2027-03-01 00:00', '2027-03-01 09:00');
    expect(await debtRemindersOf()).toEqual([
      { month: new Date('2027-03-01T00:00:00.000Z') },
    ]);
  });
});

describe('a locked Church paying on the 1st with the price missing (spec #1552)', () => {
  it('rolls the payment back and reports it, processes the run’s other hints, then records it and unlocks with one bell once the price is back', async () => {
    // A second Church in the same runs, at 212 members, paying January on time.
    const beforeJanuary = async () => {
      await buildBillChurch({
        id: SECOND_CHURCH,
        slug: SECOND_SLUG,
        trialStartDay: day('2026-01-01'),
      });
      for (const month of ['2026-12-01', '2027-01-01']) {
        await setHighestCount({
          churchId: SECOND_CHURCH,
          month: day(month),
          count: 212,
        });
      }
      at('2026-12-20 10:00');
      await saveBillingProfile({
        server: app(),
        as: `${SECOND_SLUG}-owner`,
        church: SECOND_CHURCH,
      });
    };
    let onTimeEventId = '';
    const afterJanuary = async () => {
      await ticks('2027-01-01 00:07');
      const [january] = await chargesOf(await secondBillOf('2027-01-01'));
      if (!january) throw new Error('The second Church was not charged');
      const onTime = await fake.confirm({
        chargeId: january.reference,
        paidOn: day('2027-01-04'),
      });
      await learn('2027-01-04 10:00', onTime.eventId);
      onTimeEventId = onTime.eventId;
    };
    const { decemberBillId } = await lockedAfterO3({
      beforeJanuary,
      afterJanuary,
    });
    // February is priced by January's highest count: 600 (501–1000), its price gone.
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-01-01'),
      count: 600,
    });
    await dropPrice({ memberRange: 3 });
    await ticks('2027-02-01 00:00', '2027-02-01 00:07');
    expect(await billFor(CHURCH, day('2027-02-01'))).toBeUndefined();
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
    const secondBillId = await secondBillOf('2027-02-01');
    const [secondCharge] = await chargesOf(secondBillId);
    if (!secondCharge) throw new Error('The second Church was not charged');
    const reopened = (await chargesOf(decemberBillId)).find(
      ({ state }) => state === 'payable',
    );
    if (!reopened) throw new Error('The reopened December has no charge');
    reporter.reports.length = 0;

    at('2027-02-01 10:00');
    const paid = await fake.confirm({
      chargeId: reopened.reference,
      paidOn: day('2027-02-01'),
    });
    const other = await fake.confirm({
      chargeId: secondCharge.reference,
      paidOn: day('2027-02-01'),
    });
    for (const { eventId } of [paid, other]) {
      expect((await deliver(eventId)).statusCode).toBe(200);
    }
    await tick('2027-02-01 10:00');

    // Nothing half-written: December unpaid, still locked, nobody told.
    expect((await billFor(CHURCH, day('2026-12-01')))?.status).toBe('unpaid');
    expect(await billFor(CHURCH, day('2027-02-01'))).toBeUndefined();
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
    // The bells so far: 01/01's requested turn-off and 25/01's Lock.
    const setupBells = [...REQUESTED_OFF_BELLS, ...LOCK_BELLS].toSorted();
    expect(await lockLines()).toEqual(setupBells);
    expect(reporter.reports).toContainEqual({
      error: expect.any(BillPriceMissingError),
      churchId: CHURCH,
      tags: { [BILL_MONTH_TAG]: '2027-02-01' },
    });
    const processed = new Map(
      (await hintsStored()).map(({ eventId, processed }) => [
        eventId,
        processed !== null,
      ]),
    );
    expect([
      processed.get(onTimeEventId),
      processed.get(paid.eventId),
      processed.get(other.eventId),
    ]).toEqual([true, false, true]);
    expect((await billFor(SECOND_CHURCH, day('2027-02-01')))?.status).toBe(
      'paid',
    );

    await buildPrice({
      memberRange: 3,
      priceReais: 139,
      effectiveFrom: LAUNCHED_AT,
    });
    await tick('2027-02-01 10:30');

    expect((await billFor(CHURCH, day('2026-12-01')))?.status).toBe('paid');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...setupBells, ...UNLOCK_BELLS].toSorted(),
    );
    // 139,00 × 20 / 31 = 89,677… → R$ 89,68, at 501–1000's price.
    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      memberRange: 3,
      totalCentavos: 8968,
      lines: [
        {
          module: 'scheduling',
          firstDay: '2027-01-05',
          lastDay: '2027-01-24',
          days: 20,
          unitPriceReais: 139,
          amountCentavos: 8968,
        },
      ],
    });
  });
});

describe('an overdue notice as the inbox reads it now (#2036)', () => {
  interface OverdueItem {
    needsAction: boolean;
    data: Record<string, unknown>;
  }

  /** The Church's overdue notices, newest first, by what each one asks. */
  async function overdueNotices({ as = OWNER } = {}) {
    await app().root.outboxDrainer.drainOnce({ limit: 100 });
    const answer = await app().call({
      as,
      church: CHURCH,
      method: 'GET',
      path: '/notifications?category=billing',
    });
    expect(answer.statusCode).toBe(200);
    return answer
      .json()
      .items.filter(({ kind }: { kind: string }) => kind === 'bill_overdue')
      .map(({ needsAction, data }: OverdueItem) => ({
        stage: data.stage,
        needsAction,
        nothingToLock: data.nothingToLock,
        toPay: data.toPay,
      }));
  }
  const late = { needsAction: true, nothingToLock: false };
  const toPay = { by: '2027-01-24', locked: false, hasOthers: false };

  it('names the day before the Lock from the first notice on, and the Lock once it applied', async () => {
    await chargedJanuary();
    await ticks('2027-01-14 09:00');
    expect(await overdueNotices()).toEqual([
      { ...late, stage: 'first', toPay },
    ]);

    await ticks(...NOTICE_DAYS.slice(1), '2027-01-24 23:59');
    const ahead = ['last', 'reminder', 'first'].map((stage) => ({
      ...late,
      stage,
      toPay,
    }));
    expect(await overdueNotices()).toEqual(ahead);
    expect(await overdueNotices({ as: FINANCE })).toEqual(ahead);

    await tick('2027-01-25 00:00');
    expect(await overdueNotices()).toEqual(
      ahead.map((notice) => ({
        ...notice,
        toPay: { by: null, locked: true, hasOthers: false },
      })),
    );
  });

  it('asks for nothing once the Bill is paid', async () => {
    const { chargeId } = await chargedJanuary();
    await ticks('2027-01-14 09:00');
    expect(await overdueNotices()).toHaveLength(1);
    const paid = await fake.confirm({ chargeId, paidOn: day('2027-01-15') });
    await learn('2027-01-15 10:00', paid.eventId);

    expect(await overdueNotices()).toEqual([
      { ...late, stage: 'first', needsAction: false, toPay: undefined },
    ]);
  });

  it('names no day once nothing is on to lock, nor while the Lock waits for a running block', async () => {
    await chargedJanuary();
    await buildServedBlock({
      start: '2027-01-24 23:00',
      end: '2027-01-25 02:00',
      servedMinutes: 0,
    });
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    const [waiting] = await overdueNotices();
    expect(waiting).toEqual({
      ...late,
      stage: 'last',
      toPay: { ...toPay, by: null },
    });

    await db
      .update(churchModule)
      .set({
        isOn: false,
        changedAt: dateAt('2027-01-25 00:30'),
        lockRequestedAt: null,
        lockLatestAt: null,
      })
      .where(eq(churchModule.churchId, CHURCH));
    const [off] = await overdueNotices();
    expect(off).toMatchObject({
      nothingToLock: true,
      toPay: { by: null, locked: false },
    });
  });

  it('tells who lost Finance nothing of today', async () => {
    await chargedJanuary();
    await ticks('2027-01-14 09:00');
    expect(await overdueNotices({ as: FINANCE })).toHaveLength(1);
    await db.delete(accessGrant).where(eq(accessGrant.userId, FINANCE));

    expect(await overdueNotices({ as: FINANCE })).toEqual([
      { ...late, stage: 'first', needsAction: false, toPay: undefined },
    ]);
  });
});

describe('the Lock waits for its last notice to arrive (#1918)', () => {
  const BEFORE_LAST = NOTICE_DAYS.slice(0, 2);
  const lockWords = (date: string) =>
    m.notification_bill_overdue_lock_on({ date });

  const standingDates = async () => {
    const answer = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: '/billing/standing',
    });
    return answer
      .json()
      .overdueBills.map(
        ({ lastNoticeOn, lockOn }: Record<string, string>) =>
          `${lastNoticeOn} → ${lockOn}`,
      );
  };

  const lastBells = () =>
    db
      .select({ userId: notification.userId, data: notification.data })
      .from(notification)
      // list-order: by the person each bell went to
      .where(
        and(
          eq(notification.kind, 'bill_overdue'),
          sql`${notification.data}->>'stage' = 'last'`,
        ),
      )
      .orderBy(notification.userId);

  /** Queued Fri 22/01 09:00, naming Mon 25/01, with the outbox standing still. */
  async function queuedOnly() {
    const { billId } = await chargedJanuary();
    await ticks(...BEFORE_LAST);
    await tickUndelivered('2027-01-22 09:00');
    return { billId };
  }

  /** The query of the operator's runbook, as written there. */
  async function runbookBills() {
    const runbook = readFileSync(
      new URL('../../../../docs/operations/grace-period.md', import.meta.url),
      'utf8',
    );
    const query = runbook.split('```sql\n').at(-1)?.split('```')[0];
    if (!query?.includes('SELECT')) throw new Error('No query in the runbook');
    const { rows } = await db.execute(sql.raw(query));
    return rows.map(({ bill_id }) => bill_id);
  }

  it('arrived only Tue 26/01, after the day it was queued with: every copy, the banner and the ruler name Fri 29/01, and the Lock comes then', async () => {
    const { billId } = await queuedOnly();
    await tickUndelivered('2027-01-25 00:00');
    await tickUndelivered('2027-01-26 09:00');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockAskedOf(billId)).toEqual([null]);
    // The billing email's provider answers a day later than the bells.
    await db
      .update(outboxMessage)
      .set({ scheduledFor: dateAt('2027-01-27 09:00') })
      .where(
        and(
          isWaitingLastNotice,
          eq(outboxMessage.kind, 'billing.transactional'),
        ),
      );

    at('2027-01-26 10:00');
    const memberTexts = await emailTexts('billing.bill-overdue');

    const bells = await lastBells();
    expect(bells.map(({ userId }) => userId).toSorted()).toEqual(
      [OWNER, FINANCE].toSorted(),
    );
    for (const { data } of bells) expect(data.lockOn).toBe('2027-01-29');
    const lastTexts = memberTexts.filter((text) =>
      text.includes(m.notification_bill_overdue_pix_counts()),
    );
    expect(lastTexts).toHaveLength(2);
    for (const text of lastTexts) {
      expect(text).toContain(lockWords('29/01/2027'));
    }
    expect(await standingDates()).toEqual(['2027-01-26 → 2027-01-29']);

    at('2027-01-27 10:00');
    const before = app().emailSender.delivered.length;
    await app().root.outboxDrainer.drainOnce({ limit: 100 });
    const [billingEmail] = app().emailSender.delivered.slice(before);
    expect(billingEmail?.payload.to).toBe(PAYER_PROFILE.email);
    expect(billingEmail?.request.text).toContain(lockWords('29/01/2027'));

    await tick('2027-01-28 23:59');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    await tick('2027-01-29 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-01-29 00:00'));
    expect(await standingDates()).toEqual(['2027-01-26 → 2027-01-29']);
  });

  it('one copy arrived on its day and Finance’s failed for good: the Lock comes on the named day', async () => {
    const { billId } = await queuedOnly();
    await db
      .update(outboxMessage)
      .set({ status: 'failed' })
      .where(
        and(
          isWaitingLastNotice,
          sql`${outboxMessage.payload}->'to'->>'userId' = ${FINANCE}`,
        ),
      );
    await app().root.outboxDrainer.drainOnce({ limit: 100 });
    expect((await lastBells()).map(({ userId }) => userId)).toEqual([OWNER]);
    expect(await runbookBills()).not.toContain(billId);

    await tick('2027-01-24 23:59');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    await tick('2027-01-25 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
  });

  it('none arrived: nobody is locked, and the runbook’s query lists the Bill', async () => {
    const { billId } = await queuedOnly();
    await db
      .update(outboxMessage)
      .set({ status: 'failed' })
      .where(isWaitingLastNotice);

    await ticks('2027-01-25 00:00', '2027-01-26 09:00', '2027-01-31 09:00');

    expect(await lastBells()).toEqual([]);
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockAskedOf(billId)).toEqual([null]);
    expect(await standingDates()).toEqual(['2027-01-31 → 2027-02-03']);
    expect(await runbookBills()).toEqual([billId]);
  });
});

describe('a turn-off due at the month’s end, cancelled while the Module is locked (#1918)', () => {
  /** Locked Mon 25/01, off asked for 01/02, and the vigil holds it past midnight. */
  async function lockedPastMidnight() {
    const charged = await chargedJanuary();
    await buildVigil();
    at('2027-01-20 10:00');
    const asked = await turn({ as: OWNER, church: CHURCH, isOn: false });
    expect(asked.statusCode).toBe(200);
    return charged;
  }

  it('is refused at 00:30 on 01/02, with no month left unbilled: off at 01:30, after the vigil', async () => {
    await lockedPastMidnight();
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00', '2027-02-01 00:00');
    at('2027-02-01 00:30');

    for (const { as, message } of [
      { as: OWNER, message: m.error_module_turn_off_held_billing() },
      { as: ADMIN, message: m.error_module_turn_off_held() },
    ]) {
      const refused = await cancel({ as, church: CHURCH });
      expect(refused.statusCode).toBe(409);
      expect(refused.json()).toMatchObject({
        error: 'MODULE_TURN_OFF_AUTOMATIC',
        message,
      });
    }
    expect((await schedulingState()).offRequestedAt).not.toBeNull();
    await tick('2027-02-01 01:30');
    expect(await schedulingState()).toEqual(OFF);
  });

  it('is cancelled before the 1st, locked or not, and again on the 1st once the Bill is paid', async () => {
    const { chargeId } = await lockedPastMidnight();
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    at('2027-01-26 10:00');
    expect((await cancel({ as: OWNER, church: CHURCH })).statusCode).toBe(204);
    const again = await turn({ as: OWNER, church: CHURCH, isOn: false });
    expect(again.statusCode).toBe(200);
    await tick('2027-02-01 00:00');
    const paid = await fake.confirm({ chargeId, paidOn: day('2027-01-31') });
    await learn('2027-02-01 00:20', paid.eventId);
    at('2027-02-01 00:30');

    expect((await cancel({ as: OWNER, church: CHURCH })).statusCode).toBe(204);

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    // March's Bill then charges February in full, as #1551 decided.
    await tick('2027-03-01 00:00');
    expect(await billFor(CHURCH, day('2027-03-01'))).toMatchObject({
      totalCentavos: 19800,
    });
  });
});

describe('Churches deleted whole by the operator with an overdue Bill (#1850, spec #1552)', () => {
  /** `operator delete-account --environment staging --user-id <id> --confirm <id> …`. */
  const operatorDeletes = (userId: string, deleteChurches: string[] = []) =>
    runOperatorCommand({
      db,
      billing: operatorBilling,
      accountDeletion: app().root.operatorAccountDeletion,
      argv: [
        'delete-account',
        '--environment',
        'staging',
        '--user-id',
        userId,
        '--confirm',
        userId,
        ...(deleteChurches.length > 0
          ? ['--delete-churches', deleteChurches.join(',')]
          : []),
      ],
      connected: {
        environment: 'staging',
        database: 'church_staging',
        role: 'church_staging',
      },
    });

  const billRowOf = async (billId: string) =>
    // list-order: a lookup by primary key
    (await db.select().from(bill).where(eq(bill.id, billId)))[0];

  const timelinesOf = (billId: string) =>
    db
      .select()
      .from(graceTimeline)
      // list-order: one Bill, by start
      .where(eq(graceTimeline.billId, billId))
      .orderBy(graceTimeline.startsOn);

  const modulesOf = (churchId: string) =>
    db
      .select({
        lockedSince: churchModule.lockedSince,
        isOn: churchModule.isOn,
      })
      .from(churchModule)
      // list-order: one Volunteer Scheduling row per Church
      .where(eq(churchModule.churchId, churchId));

  it('one deleted while locked, one after its first debt reminder: each Bill stays with no Church, and later runs do nothing for either', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const deletedWhole = (churchId: string) =>
      expect(log.mock.calls.flat().join('\n')).toContain(
        `Churches deleted whole: ${churchId}.`,
      );
    // The second Church, paying January (due Sun 10/01) like the first.
    await buildBillChurch({
      id: SECOND_CHURCH,
      slug: SECOND_SLUG,
      trialStartDay: day('2026-01-01'),
    });
    for (const month of ['2026-12-01', '2027-01-01']) {
      await setHighestCount({
        churchId: SECOND_CHURCH,
        month: day(month),
        count: 212,
      });
    }
    at('2026-12-20 10:00');
    await saveBillingProfile({
      server: app(),
      as: `${SECOND_SLUG}-owner`,
      church: SECOND_CHURCH,
    });
    const { billId } = await chargedJanuary();
    const secondBillId = await secondBillOf('2027-01-01');
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
    expect(await modulesOf(SECOND_CHURCH)).toEqual([
      { lockedSince: dateAt('2027-01-25 00:00'), isOn: true },
    ]);

    // The second Church deleted Tue 26/01 while locked: its Admin deletes
    // their own account first, so its Owner is its only member.
    reporter.reports.length = 0;
    at('2027-01-26 10:00');
    await operatorDeletes(`${SECOND_SLUG}-admin`);
    await operatorDeletes(`${SECOND_SLUG}-owner`, [SECOND_CHURCH]);
    deletedWhole(SECOND_CHURCH);
    const secondKept = await billRowOf(secondBillId);
    expect(secondKept).toMatchObject({
      churchId: null,
      status: 'unpaid',
      totalCentavos: 9900,
    });
    const secondTimelines = await timelinesOf(secondBillId);
    expect(secondTimelines.map(({ lockAskedAt }) => lockAskedAt)).toEqual([
      dateAt('2027-01-25 00:00'),
    ]);
    expect(await modulesOf(SECOND_CHURCH)).toEqual([]);

    // The first: off automatically on 01/02, its first debt reminder Mon 01/03.
    await ticks('2027-01-26 10:02', '2027-02-01 00:00', '2027-02-01 00:05');
    expect(await schedulingState()).toEqual(OFF);
    await ticks('2027-03-01 00:00', '2027-03-01 09:00');
    expect(await debtRemindersOf()).toEqual([
      { month: new Date('2027-03-01T00:00:00.000Z') },
    ]);
    const timelines = await timelinesOf(billId);
    expect(timelines.map(({ lockAskedAt }) => lockAskedAt)).toEqual([
      dateAt('2027-01-25 00:00'),
    ]);

    // Deleted Tue 02/03, its Admin and Finance first.
    at('2027-03-02 10:00');
    await operatorDeletes(ADMIN);
    await operatorDeletes(FINANCE);
    await operatorDeletes(OWNER, [CHURCH]);
    deletedWhole(CHURCH);
    const kept = await billRowOf(billId);
    expect(kept).toMatchObject({
      churchId: null,
      status: 'unpaid',
      totalCentavos: 9900,
    });
    expect(await timelinesOf(billId)).toEqual(timelines);
    expect(await db.select().from(debtReminder)).toEqual([]);
    expect(await modulesOf(CHURCH)).toEqual([]);

    // The next runs of apply-grace and issue-bills: nothing for either Bill.
    const outboxBefore = (await db.select().from(outboxMessage)).length;
    await ticks(
      '2027-03-02 10:02',
      '2027-03-03 09:00',
      '2027-03-08 09:00',
      '2027-04-01 00:00',
      '2027-04-01 00:05',
      '2027-04-01 00:07',
      '2027-04-01 09:00',
    );

    expect(await billRowOf(billId)).toEqual(kept);
    expect(await timelinesOf(billId)).toEqual(timelines);
    expect(await billRowOf(secondBillId)).toEqual(secondKept);
    expect(await timelinesOf(secondBillId)).toEqual(secondTimelines);
    // list-order: compared as a set
    const left = await db.select({ id: bill.id }).from(bill);
    expect(left.map(({ id }) => id).toSorted()).toEqual(
      [billId, secondBillId].toSorted(),
    );
    expect(await db.select().from(debtReminder)).toEqual([]);
    expect((await db.select().from(outboxMessage)).length).toBe(outboxBefore);
    expect(reporter.reports).toEqual([]);
  });
});
