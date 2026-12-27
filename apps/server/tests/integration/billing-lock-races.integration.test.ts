import { bill, churchModule, outboxMessage } from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  asTxContext,
  DrizzleTransactionContext,
} from '@/shared/infrastructure/repositories/drizzle-transaction-context';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  buildLockingSide,
  buildServedBlock,
  dateAt,
  LOCK_BELLS,
  lockedSince,
  lockHarness,
  lockLines,
  NOTICE_DAYS,
  schedulingState,
  UNLOCK_BELLS,
  UNLOCKED_ON,
} from '@/tests/test-support/billing-lock';
import { billedMonthsOf, billFor } from '@/tests/test-support/bills';
import { CHURCH, OWNER, SLUG } from '@/tests/test-support/charges-harness';
import {
  connect,
  type LockRacer,
  raceOnChurchLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import { moduleCalls } from '@/tests/test-support/church-modules';
import { saveBillingProfile } from '@/tests/test-support/payments';

// Each pair runs on its own connections, in both orders, the Church's lock held
// until every racer waits for it. Each pair was seen failing once in a scratch
// run (a wrong end state or answer, or a Postgres deadlock; never a waiter
// timeout), the lock kept but taken after the read it protects, as each
// describe's comment says.
// Amounts by hand: 99 a month at 151–500; February on March's Bill is
// 99,00 + 99,00 = 198,00 → 19800 centavos.

const {
  fake,
  steerable,
  buildPaying,
  billIdOf,
  reporter,
  app,
  at,
  tick,
  deliver,
  ticks,
  chargedJanuary,
  chargedJanuaryFrom16th,
} = lockHarness();
const side = buildLockingSide({
  provider: steerable.provider,
  errorReporter: reporter,
});
const { change } = moduleCalls(app);
const ADMIN = `${SLUG}-admin`;

const day = (value: string) => parseCalendarDay({ value });
const CHURCH_LOCK = 'from "church"%for no key update';

/** January locked since Mon 25/01 00:00 by the server's own jobs. */
async function lockedJanuary() {
  const charged = await chargedJanuary();
  await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
  expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
  return charged;
}

/** January's Lock asked Mon 25/01 00:00 by `billing.apply-grace` alone: it waits for Core's job. */
async function lockAskedForJanuary() {
  const charged = await chargedJanuary();
  await ticks(...NOTICE_DAYS);
  at('2027-01-25 00:00');
  await side.applyGrace.run();
  expect(await schedulingState()).toEqual({
    ...UNLOCKED_ON,
    lockRequestedAt: dateAt('2027-01-25 00:00'),
  });
  return charged;
}

/** The payment's event delivered, its hint waiting for `billing.process-payment-events`. */
async function paymentDelivered(chargeId: string, paidOn: string) {
  const { eventId } = await fake.confirm({ chargeId, paidOn: day(paidOn) });
  expect((await deliver(eventId)).statusCode).toBe(200);
}

const CHURCH_ID = ChurchId.from(CHURCH);

const pay: LockRacer = () => side.processPaymentEvents.run();
const applyLock: LockRacer = () =>
  side.manager.applyTurnOffs({ churchId: CHURCH_ID });

/** B6's Waiver as it will call the settle step: the Bill forgiven, then settled, in one transaction. */
const forgive =
  (billId: string): LockRacer =>
  () =>
    db.transaction(async (tx) => {
      const context = asTxContext(new DrizzleTransactionContext({ tx }));
      // Church, then Bill: the order every Bill change keeps.
      await new DrizzleChurchAccessRepository({ db }).lockChurch({
        churchId: CHURCH_ID,
        tx: context,
      });
      await tx
        .update(bill)
        .set({ status: 'forgiven', forgivenReason: 'waived' })
        .where(eq(bill.id, billId));
      return side.billSettler.settle({ churchId: CHURCH_ID, tx: context });
    });

/**
 * Holds the Church's lock while `queue` starts each racer and waits until it
 * waits for the lock, so the test can move the clock between them.
 */
async function underChurchLock(
  work: (queue: (racer: LockRacer) => Promise<void>) => Promise<void>,
): Promise<unknown[]> {
  const holder = await connect();
  const running: Promise<unknown>[] = [];
  try {
    await holder.query('BEGIN');
    await holder.query(
      'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
      [CHURCH],
    );
    await work(async (racer) => {
      running.push(racer());
      await waitForWaiters({
        holder,
        count: running.length,
        query: CHURCH_LOCK,
      });
    });
    await holder.query('COMMIT');
    return await Promise.all(running);
  } finally {
    await holder.end();
  }
}

/** The first overdue notice's Lock facts, as the Owner's bell has them. */
async function firstNoticeFacts() {
  // list-order: one Church's notices, filtered below
  const rows = await db
    .select({ payload: outboxMessage.payload })
    .from(outboxMessage)
    .where(eq(outboxMessage.kind, 'notification'));
  return rows.flatMap(({ payload }) => {
    const { kind, to, data } = payload as {
      kind: string;
      to: { userId: string };
      data: Record<string, unknown>;
    };
    if (kind !== 'bill_overdue' || to.userId !== OWNER) return [];
    return [{ nothingToLock: data.nothingToLock, lockOn: data.lockOn }];
  });
}

// Protection: Core's job reads the waiting Lock only once it holds the Church's
// lock. Seen failing with both reads in applyTurnOffs moved before lockChurch:
// payment first, the job applied the Lock the payment had dropped (lockedSince
// 25/01 00:00 instead of null).
describe('race 1: a payment applied against the Lock being applied', () => {
  it('Lock first: it applies and the payment unlocks it, with both bells', async () => {
    const { chargeId } = await lockAskedForJanuary();
    await paymentDelivered(chargeId, '2027-01-25');

    await raceOnChurchLock({ churchId: CHURCH, racers: [applyLock, pay] });

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
  });

  it('payment first: the waiting Lock is dropped and never applies, nobody told', async () => {
    const { chargeId } = await lockAskedForJanuary();
    await paymentDelivered(chargeId, '2027-01-25');

    await raceOnChurchLock({ churchId: CHURCH, racers: [pay, applyLock] });

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual([]);
  });
});

// Protection: issue-bills issues under the Church's lock. Seen failing with
// lockChurch taken after issueMissing: Postgres reported a deadlock (40P01) on
// the issue job's late lockChurch, the payment's issue-first question waiting
// on February's uncommitted billed month. Timing-dependent: some runs passed.
describe('race 2: a payment against the 1st’s issue and automatic turn-off', () => {
  async function expectFebruaryOnMarch() {
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
    expect(await billFor(CHURCH, day('2027-02-01'))).toBeUndefined();
    expect(await billedMonthsOf(CHURCH)).toContainEqual({
      month: '2027-02-01',
      hasBill: false,
    });
    await ticks('2027-02-01 00:01', '2027-03-01 00:00');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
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
  }

  it('issue first: February has no line and the turn-off is asked, then the payment cancels it and unlocks', async () => {
    const { chargeId } = await lockedJanuary();
    at('2027-02-01 00:00');
    await paymentDelivered(chargeId, '2027-02-01');

    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [() => side.issueBills.run(), pay],
    });

    await expectFebruaryOnMarch();
  });

  it('paid on the 1st before issue-bills: the unlock issues February first, then clears the Lock and the turn-off it asked', async () => {
    const { chargeId } = await lockedJanuary();
    at('2027-02-01 00:00');
    await paymentDelivered(chargeId, '2027-02-01');

    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [pay, () => side.issueBills.run()],
    });

    await expectFebruaryOnMarch();
  });
});

// Protection: the gate reads the Lock once, when the change starts; a change
// past it finishes, as with MODULE_OFF. Seen failing with the gate's lockedSince
// check dropped: the change started after the Lock answered 403 FORBIDDEN, not
// MODULE_LOCKED; the locked Module's permissions still refuse the write.
describe('race 3: a Scheduling change in flight against the Lock commit', () => {
  const changePrep = (ministryId: string) =>
    app().call({
      as: ADMIN,
      church: CHURCH,
      method: 'PATCH',
      path: `/ministries/${ministryId}/scheduling`,
      payload: { prepMinutes: 15 },
    });

  it('past the gate when the Lock commits: the change is saved', async () => {
    await lockAskedForJanuary();
    const { id: ministryId } = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Louvor',
    });
    const holder = await connect();
    try {
      // The change has passed the gate and waits here to write.
      await holder.query('BEGIN');
      await holder.query(
        'LOCK TABLE ministry_scheduling_settings IN SHARE MODE',
      );
      const changing = changePrep(ministryId);
      await waitForWaiters({
        holder,
        count: 1,
        query: 'ministry_scheduling_settings',
      });
      await applyLock();
      expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
      await holder.query('COMMIT');

      const res = await changing;
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ prepMinutes: 15 });
    } finally {
      await holder.end();
    }
  });

  it('started once the Lock committed: MODULE_LOCKED, nothing written', async () => {
    await lockAskedForJanuary();
    const { id: ministryId } = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Louvor',
    });
    await applyLock();

    const res = await changePrep(ministryId);

    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('MODULE_LOCKED');
  });
});

// Protection: Core reads the clock only once it holds the Church's lock. Seen
// failing with `at` read before lockChurch in changeModules: the turn-on asked
// at 23:59 and run after midnight answered 200 instead of 409 BILL_OVERDUE.
describe('race 4: a turn-on against a Bill becoming overdue at midnight', () => {
  const turnOn: LockRacer = () =>
    change({
      as: OWNER,
      church: CHURCH,
      changes: [{ module: 'scheduling', isOn: true }],
    });

  /** January due Sun 10/01, overdue from Thu 14/01, and Scheduling off since 02/01. */
  async function januaryWithSchedulingOff() {
    await chargedJanuary();
    await db
      .update(churchModule)
      .set({ isOn: false, changedAt: dateAt('2027-01-02 00:00') })
      .where(eq(churchModule.churchId, CHURCH));
  }

  it('asked at 23:59 and run after midnight: refused as overdue, and the first notice has nothing to lock', async () => {
    await januaryWithSchedulingOff();

    at('2027-01-13 23:59');
    const [turned] = await underChurchLock(async (queue) => {
      await queue(turnOn);
      at('2027-01-14 00:00');
      await queue(() => side.applyGrace.run());
    });

    const res = turned as Awaited<ReturnType<typeof change>>;
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('BILL_OVERDUE');
    expect((await schedulingState()).isOn).toBe(false);
    at('2027-01-14 08:00');
    await side.applyGrace.run();
    expect(await firstNoticeFacts()).toEqual([
      { nothingToLock: true, lockOn: null },
    ]);
  });

  it('run before midnight: turned on, and the first notice of that morning threatens the Lock', async () => {
    await januaryWithSchedulingOff();

    at('2027-01-13 23:59');
    const [turned] = await raceOnChurchLock({
      churchId: CHURCH,
      racers: [turnOn, () => side.applyGrace.run()],
    });
    expect((turned as Awaited<ReturnType<typeof change>>).statusCode).toBe(200);
    expect(await firstNoticeFacts()).toEqual([]);

    at('2027-01-14 08:00');
    await side.applyGrace.run();

    expect((await schedulingState()).isOn).toBe(true);
    expect(await firstNoticeFacts()).toEqual([
      { nothingToLock: false, lockOn: null },
    ]);
  });
});

// Protection: as race 1, Core's job reads the waiting Lock under the Church's
// lock. Seen failing with the same early read: unlock first, the job applied
// the dropped Lock (lockedSince set instead of null). Settle's and unlock's own
// lockChurch can't be shown failing here: forgive() and every other caller (the
// payment applier, saving a Billing Profile) take the Church's lock before
// settle reads anything.
describe('race 5: an unlock against a waiting Lock being applied', () => {
  async function lockWaitingForABlock() {
    const charged = await chargedJanuary();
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
    at('2027-01-25 02:00');
    return charged;
  }

  it('Lock first: it applies at 02:00, and forgiving January unlocks it with the unlock bell', async () => {
    const { billId } = await lockWaitingForABlock();

    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [applyLock, forgive(billId)],
    });

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
  });

  it('unlock first: the waiting Lock is dropped, nobody told', async () => {
    const { billId } = await lockWaitingForABlock();

    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [forgive(billId), applyLock],
    });

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual([]);
  });
});

// Protection: issue-bills reads lock_requested_at under the Church's lock. Seen
// failing with lockChurch taken after issueMissing: asked first, February was
// issued in full before the Lock request committed.
describe('race 6: a Lock asked against the 1st’s Bill being issued', () => {
  /** January's Grace Period from its first charge Sat 16/01: the Lock on Sun 31/01. */
  async function lockDueSunday() {
    await chargedJanuaryFrom16th();
    for (let date = 17; date <= 29; date += 1) {
      await tick(`2027-01-${date} 09:00`);
    }
  }

  it('asked first, a run started 23:59: February counts it as locked and the turn-off is asked', async () => {
    await lockDueSunday();

    await underChurchLock(async (queue) => {
      at('2027-01-31 23:59');
      await queue(() => side.applyGrace.run());
      at('2027-02-01 00:00');
      await queue(() => side.issueBills.run());
    });

    expect(await billFor(CHURCH, day('2027-02-01'))).toBeUndefined();
    expect(await schedulingState()).toMatchObject({
      isOn: true,
      lockRequestedAt: dateAt('2027-01-31 23:59'),
      offKind: 'automatic',
    });
  });

  it('issued first: February is full and stands, and the Lock waits for March’s turn-off', async () => {
    await lockDueSunday();

    await underChurchLock(async (queue) => {
      at('2027-02-01 00:00');
      await queue(() => side.issueBills.run());
      // A Grace run that started before midnight reaches the Church second.
      at('2027-01-31 23:59');
      await queue(() => side.applyGrace.run());
      at('2027-02-01 00:00');
    });

    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      totalCentavos: 9900,
    });
    expect(await schedulingState()).toEqual({
      ...UNLOCKED_ON,
      lockRequestedAt: dateAt('2027-01-31 23:59'),
    });
    await ticks('2027-02-01 01:30', '2027-03-01 00:00', '2027-03-01 00:01');
    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      totalCentavos: 9900,
    });
    expect(await billFor(CHURCH, day('2027-03-01'))).toBeUndefined();
    expect((await schedulingState()).isOn).toBe(false);
  });
});

// Protection: the save reads the clock only once it holds the Church's lock.
// Seen failing with `at` read before lockChurch in BillingProfileManager.save:
// asked 23:59 on the due day and run after midnight, the payer counted as
// present by the due day.
describe('race 7: a payer saved against midnight of the due day', () => {
  const savePayer: LockRacer = () =>
    saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });

  it('asked at 23:59 on Sun 10/01 and run after midnight: attached at 00:00 on 11/01', async () => {
    await buildPaying();
    await ticks('2027-01-01 00:05', '2027-01-01 00:07');
    const billId = await billIdOf('2027-01-01');

    at('2027-01-10 23:59');
    await underChurchLock(async (queue) => {
      await queue(savePayer);
      at('2027-01-11 00:00');
    });

    // list-order: a lookup by primary key
    const [row] = await db
      .select({ payerAttachedAt: bill.payerAttachedAt })
      .from(bill)
      .where(eq(bill.id, billId));
    expect(row?.payerAttachedAt).toEqual(dateAt('2027-01-11 00:00'));
  });
});

describe('the settle step, the one path that unlocks (spec #1552, section 7)', () => {
  const settle = () =>
    db.transaction((tx) =>
      side.billSettler.settle({
        churchId: CHURCH_ID,
        tx: asTxContext(new DrizzleTransactionContext({ tx })),
      }),
    );

  it('as B6 calls it after a Bill becomes forgiven: unlocked with the unlock bell, and a second call changes nothing and tells nobody', async () => {
    const { billId } = await lockedJanuary();
    at('2027-01-26 10:00');

    expect(await forgive(billId)()).toEqual({ kind: 'unlocked' });
    expect(await settle()).toEqual({ kind: 'nothing-locked' });

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
  });

  it('with an overdue Bill: nothing unlocks', async () => {
    await lockedJanuary();
    at('2027-01-26 10:00');

    expect(await settle()).toEqual({ kind: 'overdue' });
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
    expect(await lockLines()).toEqual(LOCK_BELLS);
  });

  it('with nothing locked: nothing happens and nobody is told', async () => {
    await chargedJanuary();
    at('2027-01-12 10:00');

    expect(await settle()).toEqual({ kind: 'nothing-locked' });
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual([]);
  });
});
