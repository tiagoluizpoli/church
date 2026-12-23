import { parseCalendarDay } from '@lunalabs/time';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WaiveInput } from '@/modules/billing/domain/contracts/application/bill-waiver';
import { DrizzleChargeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-charge.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import {
  platformOperatorId,
  setUpOperator,
  waiverActions,
  waiverStateOf,
} from '@/tests/test-support/bill-waiver';
import {
  buildLockingSide,
  lockHarness,
} from '@/tests/test-support/billing-lock';
import {
  APRIL,
  CHURCH,
  OWNER,
  SLUG,
} from '@/tests/test-support/charges-harness';
import {
  connect,
  type LockRacer,
  raceOnChurchLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import {
  pauseCall,
  releasePausedCalls,
} from '@/tests/test-support/paused-calls';
import {
  buildPayments,
  chargesOf,
  historyOf,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import { queued } from '@/tests/test-support/pix-automatic';

// Spec #1554 seam 4: each race on its own connections, in both orders. Every
// lock is taken Church, then Bill, so none deadlocks. The comment above each
// describe names its protection and what dropping it lets through.
// March's Bill is R$ 99,00 (212 members, 151–500): 9900 centavos.

const {
  fake,
  steerable,
  reporter,
  app,
  at,
  deliver,
  anomalies,
  buildPaying,
  billIdOf,
  chargedBillOf,
  chargedApril,
  withFinance,
} = lockHarness();
const side = buildLockingSide({
  provider: steerable.provider,
  errorReporter: reporter,
});
const createCharges = (() => {
  const job = buildPayments({
    provider: steerable.provider,
    errorReporter: reporter,
  }).jobs.find(({ name }) => name === 'billing.create-charges');
  if (!job) throw new Error('No job billing.create-charges');
  return job;
})();

const day = (value: string) => parseCalendarDay({ value });
// Any statement on the Bill waiting for a lock: its lock, or the update itself.
const BILL_LOCK = '"bill"';

beforeEach(async () => {
  await setUpOperator();
});

afterEach(() => {
  releasePausedCalls();
});

/** `operator waive --confirm` of a month, as the script calls the Waiver. */
async function waiveOf(
  month: string,
  reason = 'Test: waived in a race',
): Promise<WaiveInput> {
  return {
    churchSlug: SLUG,
    month: day(month),
    operatorId: await platformOperatorId(),
    reason,
    confirm: true,
  };
}
const waive = async (month: string, reason?: string) =>
  app().root.billWaiver.waive(await waiveOf(month, reason));

/** March's Bill issued Mon 01/03 and charged, the Owner and Finance its billing contacts. */
async function chargedMarch() {
  const charged = await chargedBillOf({
    month: '2027-03-01',
    payerSavedAt: '2027-02-20 10:00',
  });
  await withFinance();
  return charged;
}

/** March's Bill issued Mon 01/03 00:00 with its payer, not yet charged. */
async function issuedMarch() {
  await buildPaying();
  await withFinance();
  at('2027-02-20 10:00');
  await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
  at('2027-03-01 00:00');
  await side.issueBills.run();
  const billId = await billIdOf('2027-03-01');
  expect(await chargesOf(billId)).toEqual([]);
  return billId;
}

/** March's Bill issued with no Billing Profile: no charge, ever. */
async function issuedMarchWithoutPayer() {
  await buildPaying();
  await withFinance();
  at('2027-03-01 00:00');
  await side.issueBills.run();
  const billId = await billIdOf('2027-03-01');
  expect(await chargesOf(billId)).toEqual([]);
  return billId;
}

/** A provider call held until the test lets it go. */
function holdCall() {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reached = () => {};
  const held = new Promise<void>((resolve) => {
    reached = resolve;
  });
  return {
    held,
    release,
    /** Called by the steered method where it stops. */
    wait: async () => {
      reached();
      await released;
    },
  };
}

/** Waits until one statement waits for a Bill's row lock. */
async function waitForBillLockWaiter() {
  const watcher = await connect();
  try {
    await watcher.query('BEGIN');
    await waitForWaiters({ holder: watcher, count: 1, query: BILL_LOCK });
    await watcher.query('COMMIT');
  } finally {
    await watcher.end();
  }
}

const waived = (month: string) => ({
  kind: 'waived',
  church: { name: SLUG, slug: SLUG },
  month,
  totalCentavos: 9900,
  settled: 'nothing-locked',
});

const pay: LockRacer = () => side.processPaymentEvents.run();

// Protection: the update's `status = 'unpaid'` condition, then the re-read of
// the locked Bill. With a charge, the charge condition stops it too (the
// payment leaves the cancelled charge `paid`); the Bill with no charge shows
// the status condition alone: with it dropped, the Bill goes from `paid` to
// `forgiven`.
describe('race 1: a payment applied between the cancel and the commit', () => {
  it('the payment commits first: "paid meanwhile", the Waiver writes nothing', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-08 10:00');
    // The boleto paid before the cancel clears and is applied in the gap.
    steerable.steer('cancelCharge', async (input) => {
      const answer = await fake.cancelCharge(input);
      const cleared = await fake.clearCancelledBoleto({
        chargeId,
        paidOn: day('2027-03-08'),
      });
      expect((await deliver(cleared.eventId)).statusCode).toBe(200);
      await side.processPaymentEvents.run();
      return answer;
    });

    expect(await waive('2027-03-01')).toEqual({ kind: 'paid-meanwhile' });

    expect(await waiverStateOf(billId)).toEqual({
      status: 'paid',
      forgivenReason: null,
    });
    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual(['paid']);
    expect(await waiverActions()).toEqual([]);
    expect(await queued('bill_waived')).toEqual([]);
  });

  it('the Waiver commits first: the payment is recorded on the forgiven Bill, which stays forgiven (P1)', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-08 10:00');
    steerable.steer('cancelCharge', async (input) => {
      const answer = await fake.cancelCharge(input);
      const cleared = await fake.clearCancelledBoleto({
        chargeId,
        paidOn: day('2027-03-08'),
      });
      expect((await deliver(cleared.eventId)).statusCode).toBe(200);
      return answer;
    });

    const [outcome] = await raceOnChurchLock({
      churchId: CHURCH,
      racers: [() => waive('2027-03-01'), pay],
    });

    expect(outcome).toEqual(waived('2027-03-01'));
    expect(await waiverStateOf(billId)).toEqual({
      status: 'forgiven',
      forgivenReason: 'waived',
    });
    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual(['paid']);
    expect(
      anomalies().map(({ anomaly, billId: id }) => ({ anomaly, id })),
    ).toEqual([{ anomaly: 'forgiven-bill-payment', id: billId }]);
    expect(await waiverActions()).toHaveLength(1);
  });

  it('a Waiver that read "no charge" while the job stores Y and Y is paid before the commit: "paid meanwhile"', async () => {
    const billId = await issuedMarch();
    at('2027-03-01 00:01');
    const waiting = pauseCall(
      DrizzleChurchAccessRepository.prototype,
      'lockChurch',
    );
    const waiving = waive('2027-03-01');
    await waiting.paused;

    await createCharges.run();
    const [stored] = await chargesOf(billId);
    if (!stored) throw new Error('March was not charged');
    at('2027-03-01 00:02');
    const paid = await fake.confirm({
      chargeId: stored.reference,
      paidOn: day('2027-03-01'),
    });
    expect((await deliver(paid.eventId)).statusCode).toBe(200);
    await side.processPaymentEvents.run();
    waiting.release();

    expect(await waiving).toEqual({ kind: 'paid-meanwhile' });
    expect(await waiverStateOf(billId)).toEqual({
      status: 'paid',
      forgivenReason: null,
    });
    expect(await chargesOf(billId)).toEqual([
      { reference: stored.reference, state: 'paid' },
    ]);
    expect(await waiverActions()).toEqual([]);
  });
});

// Protections: order 1, the update's charge condition (no payable charge at
// all); with it dropped, the Bill is forgiven with the replacement Y payable. Order 2 with the create in flight, chargeBill's
// `owed` re-check; with it dropped, Y stays payable on a forgiven Bill.
describe('race 2: getBillPayment replaces an expired charge in the gap', () => {
  /** 2027-04-10 + 365 days, through 29/02/2028: the boleto's last day is 2028-04-09. */
  const EXPIRED = '2028-04-10 09:00';
  const pagarAgora = (billId: string) =>
    app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: `/billing/bills/${billId}/payment`,
    });

  it('the replacement commits first: "changed meanwhile", Y stays payable, and the run again cancels Y', async () => {
    const { billId, chargeId } = await chargedApril();
    at(EXPIRED);
    let replaced: Awaited<ReturnType<typeof pagarAgora>> | undefined;
    let first = true;
    steerable.steer('cancelCharge', async (input) => {
      if (first) {
        first = false;
        replaced = await pagarAgora(billId);
      }
      return await fake.cancelCharge(input);
    });

    expect(await waive(APRIL)).toEqual({ kind: 'changed-meanwhile' });

    expect(replaced?.statusCode).toBe(200);
    const [old, renewed] = await chargesOf(billId);
    expect(old).toEqual({ reference: chargeId, state: 'cancelled' });
    expect(renewed?.state).toBe('payable');
    expect(await waiverStateOf(billId)).toEqual({
      status: 'unpaid',
      forgivenReason: null,
    });
    expect(await waiverActions()).toEqual([]);

    steerable.release('cancelCharge');
    expect(await waive(APRIL)).toEqual(waived(APRIL));
    expect((await chargesOf(billId))[1]?.state).toBe('cancelled');
    expect(
      (await fake.getCharge({ chargeId: renewed?.reference ?? '' }))?.state,
    ).toEqual({ status: 'cancelled' });
  });

  it('the Waiver commits first: the replacement finds the Bill not unpaid and creates no charge', async () => {
    const { billId, chargeId } = await chargedApril();
    at(EXPIRED);
    const instructions = holdCall();
    steerable.steer('getPaymentInstructions', async (input) => {
      const answer = await fake.getPaymentInstructions(input);
      await instructions.wait();
      return answer;
    });
    const creates: string[] = [];
    steerable.steer('createCharge', async (input) => {
      creates.push('create');
      return await fake.createCharge(input);
    });
    const paying = pagarAgora(billId);
    await instructions.held;

    expect(await waive(APRIL)).toEqual(waived(APRIL));
    instructions.release();
    const response = await paying;

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('BILL_NOT_PAYABLE');
    expect(creates).toEqual([]);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
    ]);
    expect(await waiverStateOf(billId)).toEqual({
      status: 'forgiven',
      forgivenReason: 'waived',
    });
  });

  it('the Waiver commits while the replacement Y is being created: Y is stored, found not owed and cancelled; 409 BILL_NOT_PAYABLE', async () => {
    const { billId, chargeId } = await chargedApril();
    at(EXPIRED);
    const creating = holdCall();
    steerable.steer('createCharge', async (input) => {
      await creating.wait();
      return await fake.createCharge(input);
    });
    const paying = pagarAgora(billId);
    await creating.held;
    // The replacement cancelled X, ours and the provider's, before creating.
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
    ]);

    expect(await waive(APRIL)).toEqual(waived(APRIL));
    creating.release();
    const response = await paying;

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('BILL_NOT_PAYABLE');
    const [old, renewed] = await chargesOf(billId);
    expect(old).toEqual({ reference: chargeId, state: 'cancelled' });
    expect(renewed?.state).toBe('cancelled');
    expect(
      (await fake.getCharge({ chargeId: renewed?.reference ?? '' }))?.state,
    ).toEqual({ status: 'cancelled' });
    expect(await waiverStateOf(billId)).toEqual({
      status: 'forgiven',
      forgivenReason: 'waived',
    });
    const [action] = await waiverActions();
    expect(action?.before).toMatchObject({ charge: 'none' });
  });
});

// Protections: order 1, the charge condition and the Bill's lock taken before
// the update (a waiting update's sub-select keeps its first snapshot); with
// either dropped, the Bill is forgiven with Y payable. Order 2, chargeBill's
// `owed` re-check under the Bill's lock; with it dropped, Y stays payable on a
// forgiven Bill.
describe('race 3: create-charges waiting for the provider (March issued Mon 01/03 00:00)', () => {
  it('the charge is stored first, the Waiver waiting on the Bill: "changed meanwhile", and the run again cancels Y', async () => {
    const billId = await issuedMarch();
    at('2027-03-01 00:01');
    // The job holds the Bill's lock, its charge not yet written.
    const storing = pauseCall(DrizzleChargeRepository.prototype, 'saveCharge');
    const charging = createCharges.run();
    await storing.paused;
    const waiving = waive('2027-03-01');
    await waitForBillLockWaiter();
    storing.release();
    await charging;

    expect(await waiving).toEqual({ kind: 'changed-meanwhile' });
    const [stored] = await chargesOf(billId);
    expect(stored?.state).toBe('payable');
    expect(await waiverStateOf(billId)).toEqual({
      status: 'unpaid',
      forgivenReason: null,
    });

    at('2027-03-01 00:02');
    expect(await waive('2027-03-01')).toEqual(waived('2027-03-01'));
    expect(await chargesOf(billId)).toEqual([
      { reference: stored?.reference, state: 'cancelled' },
    ]);
    expect(
      (await fake.getCharge({ chargeId: stored?.reference ?? '' }))?.state,
    ).toEqual({ status: 'cancelled' });
  });

  it('the Waiver commits at 00:02 while the provider answers: the job stores Y, finds the Bill forgiven and cancels it', async () => {
    const billId = await issuedMarch();
    at('2027-03-01 00:01');
    const creating = holdCall();
    steerable.steer('createCharge', async (input) => {
      await creating.wait();
      return await fake.createCharge(input);
    });
    const charging = createCharges.run();
    await creating.held;

    at('2027-03-01 00:02');
    expect(await waive('2027-03-01')).toEqual(waived('2027-03-01'));
    creating.release();
    await charging;

    const [stored] = await chargesOf(billId);
    expect(stored?.state).toBe('cancelled');
    expect(
      (await fake.getCharge({ chargeId: stored?.reference ?? '' }))?.state,
    ).toEqual({ status: 'cancelled' });
    expect(await waiverStateOf(billId)).toEqual({
      status: 'forgiven',
      forgivenReason: 'waived',
    });
  });
});

// Protection: the update's status condition alone, then the re-read under the
// Bill's lock: the first Waiver's cancel leaves the charge cancelled, so the
// second reads no charge, which the charge condition lets through. With it dropped, two Operator Actions and two bells
// each, with a charge or without.
describe('race 4: two Waivers at once', () => {
  for (const [order, first, second] of [
    ['A first', 'Test: A', 'Test: B'],
    ['B first', 'Test: B', 'Test: A'],
  ] as const) {
    it(`${order}, with a charge: the first waives, the second answers "already waived on 2027-03-03"; one record, one bell each`, async () => {
      const { billId, chargeId } = await chargedMarch();
      at('2027-03-03 10:00');
      const cancels: string[] = [];
      steerable.steer('cancelCharge', async (input) => {
        cancels.push(input.chargeId);
        return await fake.cancelCharge(input);
      });

      const outcomes = await raceOnChurchLock({
        churchId: CHURCH,
        racers: [
          () => waive('2027-03-01', first),
          () => waive('2027-03-01', second),
        ],
      });

      expect(outcomes).toEqual([
        waived('2027-03-01'),
        { kind: 'already-waived', on: '2027-03-03' },
      ]);
      // The first's cancel marks our row before it waits: the second reads no charge.
      expect(cancels).toEqual([chargeId]);
      expect((await waiverActions()).map(({ reason }) => reason)).toEqual([
        first,
      ]);
      expect(await queued('bill_waived')).toHaveLength(2);
      expect(await chargesOf(billId)).toEqual([
        { reference: chargeId, state: 'cancelled' },
      ]);
    });

    it(`${order}, with no charge: the first waives, the second answers "already waived"; one record, one bell each`, async () => {
      const billId = await issuedMarchWithoutPayer();
      at('2027-03-03 10:00');

      const outcomes = await raceOnChurchLock({
        churchId: CHURCH,
        racers: [
          () => waive('2027-03-01', first),
          () => waive('2027-03-01', second),
        ],
      });

      expect(outcomes).toEqual([
        waived('2027-03-01'),
        { kind: 'already-waived', on: '2027-03-03' },
      ]);
      expect((await waiverActions()).map(({ reason }) => reason)).toEqual([
        first,
      ]);
      expect(await queued('bill_waived')).toHaveLength(2);
      expect(await waiverStateOf(billId)).toEqual({
        status: 'forgiven',
        forgivenReason: 'waived',
      });
    });
  }
});

// Protection: the update's second charge condition, the cancelled charge
// still cancelled. A cancel webhook applied first leaves it cancelled, which
// waives in one run; paid and refunded whole between the cancel and the commit
// it is `refunded`: with that part dropped, the Bill is forgiven after the
// money moved.
describe('the cancelled charge changing in the gap', () => {
  it('the cancel webhook applied before the commit: waived in one run, one record, one bell each, and create-charges adds no charge', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-03 10:00');
    steerable.steer('cancelCharge', async (input) => {
      const answer = await fake.cancelCharge(input);
      const cancelled = (await fake.listEvents({ chargeId })).at(-1);
      if (cancelled?.type !== 'cancelled') throw new Error('No cancel event');
      expect((await deliver(cancelled.eventId)).statusCode).toBe(200);
      await side.processPaymentEvents.run();
      expect(await chargesOf(billId)).toEqual([
        { reference: chargeId, state: 'cancelled' },
      ]);
      return answer;
    });

    expect(await waive('2027-03-01')).toEqual(waived('2027-03-01'));
    steerable.release('cancelCharge');
    await createCharges.run();

    expect(await waiverStateOf(billId)).toEqual({
      status: 'forgiven',
      forgivenReason: 'waived',
    });
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
    ]);
    expect(await waiverActions()).toHaveLength(1);
    expect(await queued('bill_waived')).toHaveLength(2);
  });

  it('paid and refunded whole between the cancel and the commit: "changed meanwhile", the charge stays refunded, nothing written; the run again waives with no provider call', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-03 10:00');
    // The commit's first step: the cancel and its row are done by then.
    const committing = pauseCall(
      DrizzleChurchAccessRepository.prototype,
      'lockChurch',
    );
    const waiving = waive('2027-03-01');
    await committing.paused;
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
    ]);
    const cleared = await fake.clearCancelledBoleto({
      chargeId,
      paidOn: day('2027-03-02'),
    });
    const refunded = await fake.refund({ chargeId });
    for (const { eventId } of [cleared, refunded]) {
      expect((await deliver(eventId)).statusCode).toBe(200);
    }
    await side.processPaymentEvents.run();
    committing.release();

    expect(await waiving).toEqual({ kind: 'changed-meanwhile' });

    expect(await waiverStateOf(billId)).toEqual({
      status: 'unpaid',
      forgivenReason: null,
    });
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'refunded' },
    ]);
    expect(await waiverActions()).toEqual([]);
    expect(await queued('bill_waived')).toEqual([]);

    const calls: string[] = [];
    steerable.steer('cancelCharge', async (input) => {
      calls.push(`cancel ${input.chargeId}`);
      return await fake.cancelCharge(input);
    });
    expect(await waive('2027-03-01')).toEqual(waived('2027-03-01'));
    expect(calls).toEqual([]);
    const [action] = await waiverActions();
    expect(action?.before).toMatchObject({ charge: 'none' });
  });
});
