import {
  bill,
  charge,
  churchModule,
  debtReminder,
  organization,
} from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCompositionRoot } from '@/main/di/composition-root';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  platformOperatorId,
  setUpOperator,
  WAIVER_REASON,
  waiveCommand,
  waiveRefusal,
  waiverActions,
  waiverStateOf,
} from '@/tests/test-support/bill-waiver';
import {
  AUTOMATIC_OFF_BELLS,
  buildServedBlock,
  buildVigil,
  dateAt,
  FINANCE,
  LOCK_BELLS,
  lockedSince,
  lockHarness,
  lockLines,
  NOTICE_DAYS,
  OFF,
  REQUESTED_OFF_BELLS,
  schedulingState,
  setGracePeriod,
  UNLOCK_BELLS,
  UNLOCKED_ON,
} from '@/tests/test-support/billing-lock';
import {
  billFor,
  dropPrice,
  setHighestCount,
} from '@/tests/test-support/bills';
import { CHURCH, OWNER, SLUG } from '@/tests/test-support/charges-harness';
import { moduleCalls } from '@/tests/test-support/church-modules';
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
import { buildPrice, LAUNCHED_AT } from '@/tests/test-support/price-table';

// Spec #1554 table A, 2027 in America/Sao_Paulo. Every amount by hand from the
// Church's 212 members (151–500, Escala R$ 99 a month): a whole month is
// 99 × 100 = 9900 centavos; 06/04–30/04 is 25 of 30 days, 99 × 25 / 30 =
// 82,50 → 8250; May's Bill after a whole April is 9900 + 9900 = 19800, after
// 06/04–30/04 it is 8250 + 9900 = 18150.
// March's Bill: issued Mon 01/03, due Wed 10/03, on time Thu 11 and Fri 12,
// overdue Sat 13/03, reminder Wed 17/03, last notice Mon 22/03, locked
// Thu 25/03 00:00 (Grace Period 15).

const {
  fake,
  steerable,
  reporter,
  app,
  at,
  tick,
  ticks,
  learn,
  deliver,
  anomalies,
  buildPaying,
  billIdOf,
  chargedBillOf,
  withFinance,
  chargedJanuaryFrom16th,
} = lockHarness();
const { change, turn } = moduleCalls(app);
const payments = buildPayments({
  provider: steerable.provider,
  errorReporter: reporter,
});
const jobNamed = (name: string) => {
  const job = payments.jobs.find((candidate) => candidate.name === name);
  if (!job) throw new Error(`No job ${name}`);
  return job;
};
const createCharges = jobNamed('billing.create-charges');
const processPaymentEvents = jobNamed('billing.process-payment-events');

const day = (value: string) => parseCalendarDay({ value });
const MARCH = '2027-03';
const MARCH_NOTICE_DAYS = [
  '2027-03-13 09:00',
  '2027-03-17 09:00',
  '2027-03-22 09:00',
];
const waiver = () => app().root.billWaiver;
const waive = (month = MARCH) =>
  waiveCommand({ waiver: waiver(), church: SLUG, month });

beforeEach(async () => {
  await setUpOperator();
});

afterEach(() => {
  releasePausedCalls();
});

/** March's Bill issued Mon 01/03 and charged, the Owner and Finance its billing contacts. */
async function chargedMarch() {
  const charged = await chargedBillOf({
    month: '2027-03-01',
    payerSavedAt: '2027-02-20 10:00',
  });
  await withFinance();
  return charged;
}

/** March locked since Thu 25/03 00:00 by the server's own jobs. */
async function lockedMarch() {
  const charged = await chargedMarch();
  await ticks(...MARCH_NOTICE_DAYS, '2027-03-25 00:00');
  expect(await schedulingState()).toEqual(lockedSince('2027-03-25 00:00'));
  return charged;
}

/** Every call `work` makes to the provider, the provider answering as itself. */
async function providerCallsOf(work: () => Promise<unknown>) {
  const calls: string[] = [];
  steerable.steer('cancelCharge', async (input) => {
    calls.push(`cancel ${input.chargeId}`);
    return await fake.cancelCharge(input);
  });
  steerable.steer('getCharge', async (input) => {
    calls.push(`get ${input.chargeId}`);
    return await fake.getCharge(input);
  });
  steerable.steer('findLiveCharge', async (input) => {
    calls.push(`find ${input.reference}`);
    return await fake.findLiveCharge(input);
  });
  steerable.steer('createCharge', async (input) => {
    calls.push('create');
    return await fake.createCharge(input);
  });
  try {
    await work();
  } finally {
    for (const method of [
      'cancelCharge',
      'getCharge',
      'findLiveCharge',
      'createCharge',
    ] as const) {
      steerable.release(method);
    }
  }
  return calls;
}

/** The Waiver bells queued so far, by addressee. */
const waivedBells = async () =>
  (await queued('bill_waived')).toSorted((a, b) => a.to.localeCompare(b.to));

/** The Owner's and Finance's Waiver bell of a Bill of R$ 99,00. */
const waivedBellsOf = (billId: string, month: string) =>
  [FINANCE, OWNER].map((to) => ({
    to,
    data: expect.objectContaining({ billId, month, amountCentavos: 9900 }),
  }));

interface ActionOfInput {
  /** São Paulo's wall clock. */
  at: string;
  billId: string;
  month: string;
  /** The charge cancelled; omitted for none. */
  chargeId?: string;
}

/** The one Operator Action a Waiver of R$ 99,00 writes. */
async function actionOf({
  at: wallClock,
  billId,
  month,
  chargeId,
}: ActionOfInput) {
  return {
    at: dateAt(wallClock),
    operatorId: await platformOperatorId(),
    churchId: CHURCH,
    churchName: SLUG,
    reason: WAIVER_REASON,
    before: {
      billId,
      month,
      totalCentavos: 9900,
      status: 'unpaid',
      charge: chargeId ?? 'none',
    },
    after: {
      status: 'forgiven',
      forgivenReason: 'waived',
      charge: chargeId ? 'cancelled' : 'none',
    },
  };
}

/** Everything a Waiver writes, to show a run wrote none of it. */
async function writtenFor(billId: string) {
  return {
    bill: await waiverStateOf(billId),
    charges: await chargesOf(billId),
    actions: await waiverActions(),
    bells: await waivedBells(),
  };
}

const FORGIVEN = { status: 'forgiven', forgivenReason: 'waived' };
/** The answer's first line: the Church by name and slug, as resolved. */
const NAMED = `Church: ${SLUG} (${SLUG}).\n`;
const UNPAID = { status: 'unpaid', forgivenReason: null };

describe('operator waive (spec #1554 table A)', () => {
  it('previews without --confirm: the Bill, R$ 99.00, its charge and what will happen; nothing written, no provider call', async () => {
    const { billId } = await chargedMarch();
    at('2027-03-03 10:00');
    const before = await writtenFor(billId);

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waiveCommand({
        waiver: waiver(),
        church: SLUG,
        month: MARCH,
        confirm: false,
      });
    });

    expect(output).toBe(
      [
        `Church: ${SLUG} (${SLUG}).`,
        'Bill 2027-03: R$ 99.00, unpaid, due 2027-03-10, overdue: no.',
        'Charge: fake, ordinary, payable.',
        'Lock: none.',
        'Will be waived.',
        'A boleto paid in the last days may still arrive; see the runbook.',
        'Nothing changed. Run it again with --confirm to waive it.',
      ].join('\n'),
    );
    expect(calls).toEqual([]);
    expect(await writtenFor(billId)).toEqual(before);
  });

  it('names the Church without its control characters, in the preview and once waived', async () => {
    await chargedMarch();
    await db
      .update(organization)
      .set({ name: 'Igreja\nNova\u001b[31m' })
      .where(eq(organization.id, CHURCH));
    at('2027-03-03 10:00');

    const preview = await waiveCommand({
      waiver: waiver(),
      church: SLUG,
      month: MARCH,
      confirm: false,
    });
    expect(preview.split('\n')[0]).toBe(`Church: Igreja Nova [31m (${SLUG}).`);
    expect(await waive()).toBe(
      `Church: Igreja Nova [31m (${SLUG}).\nBill 2027-03 waived: R$ 99.00.`,
    );
  });

  it('before its due day: one cancel, forgiven as waived, one bell each for the Owner and Finance, one record, nothing to unlock', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-03 10:00');

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waive();
    });

    expect(output).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);
    expect(calls).toEqual([`cancel ${chargeId}`]);
    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
    ]);
    expect((await fake.getCharge({ chargeId }))?.state).toEqual({
      status: 'cancelled',
    });
    expect(await waiverActions()).toEqual([
      await actionOf({
        at: '2027-03-03 10:00',
        billId,
        month: MARCH,
        chargeId,
      }),
    ]);
    const bells = await waivedBells();
    expect(bells).toEqual(waivedBellsOf(billId, '2027-03-01'));
    // The reason stays in the Operator Action alone.
    expect(JSON.stringify(bells)).not.toContain(WAIVER_REASON);
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual([]);

    // Faturamento: "Dispensada", with no Pagar agora.
    const billing = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: '/billing',
    });
    expect(billing.statusCode).toBe(200);
    expect(billing.json().currentBill).toMatchObject({
      id: billId,
      standing: 'nothing-to-pay',
      forgivenReason: 'waived',
      canPay: false,
    });
    expect(JSON.stringify(billing.json())).not.toContain(WAIVER_REASON);
  });

  it('run twice: "Already waived on 2027-03-03", exit 0, no provider call, still one record', async () => {
    const { billId } = await chargedMarch();
    at('2027-03-03 10:00');
    await waive();
    at('2027-03-04 09:00');

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waive();
    });

    expect(output).toBe('Already waived on 2027-03-03. Nothing changed.');
    expect(calls).toEqual([]);
    expect(await waiverActions()).toHaveLength(1);
    expect(await waivedBells()).toEqual(waivedBellsOf(billId, '2027-03-01'));
  });

  it('refuses a paid Bill and a R$ 0 one (exit 1), answers a below-minimum one (exit 0) and a missing month; nothing written', async () => {
    await buildPaying();
    await ticks('2027-03-01 00:05', '2027-03-01 00:07');
    const marchId = await billIdOf('2027-03-01');
    const answers: Record<string, string> = {};
    for (const [status, reason, total] of [
      ['paid', null, 9900],
      ['nothing-to-pay', null, 0],
      ['forgiven', 'below_minimum', 9900],
    ] as const) {
      await db
        .update(bill)
        .set({ status, forgivenReason: reason, totalCentavos: total })
        .where(eq(bill.id, marchId));
      const run = { waiver: waiver(), church: SLUG, month: MARCH };
      answers[`${status} ${reason ?? ''}`.trim()] =
        status === 'forgiven'
          ? await waiveCommand(run)
          : await waiveRefusal(run);
    }

    expect(answers).toEqual({
      paid: 'Bill is paid; not waived.',
      'nothing-to-pay': 'Bill is R$ 0; nothing to waive.',
      'forgiven below_minimum':
        "Already forgiven: below the provider's minimum. Nothing changed.",
    });
    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: '2027-04' }),
    ).toBe('No Bill for 2027-04.');
    expect(await waiverActions()).toEqual([]);
    expect(await waivedBells()).toEqual([]);
  });

  it('refuses a missing or blank --reason and a month not yyyy-MM, changing nothing', async () => {
    const { billId } = await chargedMarch();
    at('2027-03-03 10:00');
    const before = await writtenFor(billId);
    const run = { waiver: waiver(), church: SLUG, month: MARCH };

    expect(await waiveRefusal({ ...run, reason: null })).toMatch(/--reason/);
    expect(await waiveRefusal({ ...run, reason: '   ' })).toMatch(/--reason/);
    expect(await waiveRefusal({ ...run, month: '2027-3' })).toBe(
      '--month must be yyyy-MM, not "2027-3".',
    );
    expect(await writtenFor(billId)).toEqual(before);
    expect(
      (await fake.getCharge({ chargeId: before.charges[0]?.reference ?? '' }))
        ?.state,
    ).toEqual({
      status: 'payable',
    });
  });

  it('refuses --confirm with a value and a repeated --church or --month, changing nothing', async () => {
    const { billId } = await chargedMarch();
    at('2027-03-03 10:00');
    const before = await writtenFor(billId);
    const run = { waiver: waiver(), church: SLUG, month: MARCH };

    expect(
      await waiveRefusal({
        ...run,
        confirm: false,
        extra: ['--confirm', 'false'],
      }),
    ).toMatch(/^A value without its flag/);
    expect(
      await waiveRefusal({ ...run, extra: ['--church', 'another-church'] }),
    ).toMatch(/^--church is given twice\./);
    expect(
      await waiveRefusal({ ...run, extra: ['--month', '2027-04'] }),
    ).toMatch(/^--month is given twice\./);
    expect(await waiveRefusal({ ...run, extra: ['--day', '1'] })).toMatch(
      /^--day is not a flag of this command\./,
    );
    expect(await writtenFor(billId)).toEqual(before);
  });

  it('already paid at the provider, not yet learnt: exit 1, the Bill paid and its payment-confirmed bell queued on return; a later job run changes nothing', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-03 10:00');
    const paid = await fake.confirm({ chargeId, paidOn: day('2027-03-03') });

    let refusal = '';
    const calls = await providerCallsOf(async () => {
      refusal = await waiveRefusal({
        waiver: waiver(),
        church: SLUG,
        month: MARCH,
      });
    });

    expect(refusal).toBe('Bill was already paid; not waived.');
    expect(calls).toEqual([`cancel ${chargeId}`, `get ${chargeId}`]);
    expect(await waiverStateOf(billId)).toEqual({
      status: 'paid',
      forgivenReason: null,
    });
    const confirmed = await queued('payment_confirmed');
    expect(confirmed.map(({ to }) => to).toSorted()).toEqual([FINANCE, OWNER]);
    expect(await waiverActions()).toEqual([]);
    expect(await waivedBells()).toEqual([]);

    await learn('2027-03-03 10:05', paid.eventId);

    expect(await waiverStateOf(billId)).toEqual({
      status: 'paid',
      forgivenReason: null,
    });
    expect(await queued('payment_confirmed')).toEqual(confirmed);
    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual(['paid']);
  });

  it('a payment on its way (P1): paid Wed 10/03, waived Thu 11/03, cleared Fri 12/03; the Bill stays forgiven, the payment recorded and reported, and a whole refund learnt Mon 15/03 leaves it forgiven', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-11 10:00');
    expect(await waive()).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);

    at('2027-03-12 09:00');
    const cleared = await fake.clearCancelledBoleto({
      chargeId,
      paidOn: day('2027-03-10'),
    });
    await learn('2027-03-12 10:00', cleared.eventId);

    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual(['paid']);
    expect(
      anomalies().map(({ anomaly, billId: id }) => ({ anomaly, id })),
    ).toEqual([{ anomaly: 'forgiven-bill-payment', id: billId }]);

    at('2027-03-15 09:00');
    const refund = await fake.refund({ chargeId });
    await learn('2027-03-15 10:00', refund.eventId);

    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect((await historyOf(billId)).map(({ kind }) => kind)).toEqual([
      'paid',
      'refunded',
    ]);
    expect(await waiverActions()).toHaveLength(1);
  });

  it('the provider down, Mon 29/03 10:00 on a locked Church: exit 1 "Nothing changed. Run it again." with the cause; nothing written, still locked', async () => {
    const { billId } = await lockedMarch();
    steerable.steer('cancelCharge', async () => {
      throw new Error('The provider is down');
    });
    at('2027-03-29 10:00');
    const before = await writtenFor(billId);

    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: MARCH }),
    ).toBe('Nothing changed. Run it again.\nCause: The provider is down');

    expect(await writtenFor(billId)).toEqual(before);
    expect(await schedulingState()).toEqual(lockedSince('2027-03-25 00:00'));
    expect(await lockLines()).toEqual(LOCK_BELLS);
  });

  /** March charged, then a Waiver whose commit fails after the cancel. */
  async function waiverFailedAfterCancel() {
    const charged = await chargedMarch();
    at('2027-03-03 10:00');
    vi.spyOn(
      DrizzleOperatorActionRepository.prototype,
      'record',
    ).mockRejectedValueOnce(
      new Error('Planted: the record cannot be written.'),
    );

    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: MARCH }),
    ).toBe(
      'Not waived: the charge is cancelled, and the Bill stays unpaid and gets a new charge. Run it again once the cause is fixed.\nCause: Planted: the record cannot be written.',
    );
    expect(
      (await fake.getCharge({ chargeId: charged.chargeId }))?.state,
    ).toEqual({
      status: 'cancelled',
    });
    expect(await chargesOf(charged.billId)).toEqual([
      { reference: charged.chargeId, state: 'cancelled' },
    ]);
    expect(await waiverStateOf(charged.billId)).toEqual(UNPAID);
    expect(await waiverActions()).toEqual([]);
    expect(await waivedBells()).toEqual([]);
    return charged;
  }

  it('the commit failing after the cancel: exit 1 naming the cancel and the cause; our row cancelled, create-charges charges the Bill again, and the run again cancels that charge and commits', async () => {
    const { billId, chargeId } = await waiverFailedAfterCancel();

    await createCharges.run();
    const [, again] = await chargesOf(billId);
    expect(again?.state).toBe('payable');

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waive();
    });

    expect(output).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);
    expect(calls).toEqual([`cancel ${again?.reference}`]);
    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
      { reference: again?.reference, state: 'cancelled' },
    ]);
    expect(await waiverActions()).toHaveLength(1);
  });

  it('the commit failing after the cancel, run again before create-charges: the provider has no charge left to cancel, the Bill waived with none', async () => {
    const { billId, chargeId } = await waiverFailedAfterCancel();

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waive();
    });

    expect(output).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);
    expect(calls).toEqual([`find ${billId}`]);
    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
    ]);
    expect(await waiverActions()).toHaveLength(1);
  });

  it('the commit failing on a Bill with no charge: exit 1 "Not waived: the Bill is unchanged." with the cause; nothing written', async () => {
    await buildPaying();
    await withFinance();
    await ticks('2027-03-01 00:05', '2027-03-01 00:07');
    const billId = await billIdOf('2027-03-01');
    at('2027-03-03 10:00');
    const before = await writtenFor(billId);
    vi.spyOn(
      DrizzleOperatorActionRepository.prototype,
      'record',
    ).mockRejectedValueOnce(
      new Error('Planted: the record cannot be written.'),
    );

    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: MARCH }),
    ).toBe(
      'Not waived: the Bill is unchanged.\nCause: Planted: the record cannot be written.',
    );
    expect(await writtenFor(billId)).toEqual(before);
  });

  it('the Church deleted between the read and the commit: "The Bill changed meanwhile. Run it again.", the Bill unchanged, no record, no bell', async () => {
    await buildPaying();
    await withFinance();
    await ticks('2027-03-01 00:05', '2027-03-01 00:07');
    const billId = await billIdOf('2027-03-01');
    at('2027-03-03 10:00');
    const committing = pauseCall(
      DrizzleChurchAccessRepository.prototype,
      'lockChurch',
    );
    const refused = waiveRefusal({
      waiver: waiver(),
      church: SLUG,
      month: MARCH,
    });
    await committing.paused;
    await db.delete(organization).where(eq(organization.id, CHURCH));
    committing.release();

    expect(await refused).toBe('The Bill changed meanwhile. Run it again.');
    expect(await waiverStateOf(billId)).toEqual(UNPAID);
    expect(await waiverActions()).toEqual([]);
    expect(await waivedBells()).toEqual([]);
  });

  it('"already paid" at the provider but refunded whole since: the Bill stays unpaid, "The Bill changed meanwhile. Run it again.", no record', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-03 10:00');
    await fake.confirm({ chargeId, paidOn: day('2027-03-03') });
    await fake.refund({ chargeId });

    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: MARCH }),
    ).toBe('The Bill changed meanwhile. Run it again.');

    expect(await waiverStateOf(billId)).toEqual(UNPAID);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'refunded' },
    ]);
    // Paid and refunded on the same day: compared without their order.
    expect(
      (await historyOf(billId)).map(({ kind }) => kind).toSorted(),
    ).toEqual(['paid', 'refunded']);
    expect(await waiverActions()).toEqual([]);
    expect(await waivedBells()).toEqual([]);
  });

  it('the price missing on the 1st, locked (O3): the settle step refuses, the whole commit rolls back and the answer names the cause; with the price back, the run again waives and unlocks', async () => {
    // O3's shape (spec #1552): December paid, Scheduling off by request 01/01,
    // on again Tue 05/01, December refunded whole Sun 10/01, locked Mon 25/01.
    await buildPaying();
    await withFinance();
    at('2026-11-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await ticks('2026-12-01 00:05', '2026-12-01 00:07');
    const billId = await billIdOf('2026-12-01');
    const [december] = await chargesOf(billId);
    if (!december) throw new Error('December was not charged');
    const paid = await fake.confirm({
      chargeId: december.reference,
      paidOn: day('2026-12-08'),
    });
    await learn('2026-12-08 10:00', paid.eventId);
    at('2026-12-20 10:00');
    expect(
      (await turn({ as: OWNER, church: CHURCH, isOn: false })).statusCode,
    ).toBe(200);
    await ticks('2027-01-01 00:00', '2027-01-01 00:05');
    at('2027-01-05 10:00');
    const on = await change({
      as: OWNER,
      church: CHURCH,
      changes: [{ module: 'scheduling', isOn: true }],
    });
    expect(on.statusCode).toBe(200);
    const refund = await fake.refund({ chargeId: december.reference });
    await learn('2027-01-10 10:00', refund.eventId);
    await ticks(...NOTICE_DAYS, '2027-01-25 00:00');
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
    // February bills 05/01–24/01 at January's highest count: 600 (501–1000),
    // its price gone; the 1st's issue has not run yet.
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-01-01'),
      count: 600,
    });
    await dropPrice({ memberRange: 3 });
    at('2027-02-01 00:30');
    const bellsBefore = await lockLines();
    expect(bellsBefore).toEqual(
      [...REQUESTED_OFF_BELLS, ...LOCK_BELLS].toSorted(),
    );

    const refusal = await waiveRefusal({
      waiver: waiver(),
      church: SLUG,
      month: '2026-12',
    });
    // December reopened: its refunded charge, and the one charged again on
    // 10/01. The Waiver cancelled that one at the provider before the commit.
    expect(refusal).toBe(
      "Not waived: the charge is cancelled, and the Bill stays unpaid and gets a new charge. Run it again once the cause is fixed.\nCause: The Church's Modules can't change now: BILL_PRICE_MISSING.",
    );
    const [refunded, again] = await chargesOf(billId);
    expect([refunded?.state, again?.state]).toEqual(['refunded', 'cancelled']);
    expect(
      (await fake.getCharge({ chargeId: again?.reference ?? '' }))?.state,
    ).toEqual({ status: 'cancelled' });
    expect(await waiverStateOf(billId)).toEqual(UNPAID);
    expect(await billFor(CHURCH, day('2027-02-01'))).toBeUndefined();
    expect(await schedulingState()).toEqual(lockedSince('2027-01-25 00:00'));
    expect(await waiverActions()).toEqual([]);
    expect(await waivedBells()).toEqual([]);
    expect(await lockLines()).toEqual(bellsBefore);

    await buildPrice({
      memberRange: 3,
      priceReais: 139,
      effectiveFrom: LAUNCHED_AT,
    });
    // December's 3 members (1–150): R$ 50,00 for the whole month.
    expect(await billFor(CHURCH, day('2026-12-01'))).toMatchObject({
      memberRange: 1,
      totalCentavos: 5000,
      lines: [
        {
          module: 'scheduling',
          kind: 'full',
          firstDay: '2026-12-01',
          lastDay: '2026-12-31',
          days: 31,
          unitPriceReais: 50,
          amountCentavos: 5000,
        },
      ],
    });
    expect(await waive('2026-12')).toBe(
      `${NAMED}Bill 2026-12 waived: R$ 50.00. Church unlocked.`,
    );
    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await waiverActions()).toHaveLength(1);
    expect(await lockLines()).toEqual(
      [...bellsBefore, ...UNLOCK_BELLS].toSorted(),
    );
    // 139,00 × 20 / 31 = 89,677… → R$ 89,68, at 501–1000's price.
    expect((await billFor(CHURCH, day('2027-02-01')))?.totalCentavos).toBe(
      8968,
    );
  });

  it('locked with another Bill overdue, Grace Period 60: the preview says the Lock stays, and after --confirm the Church is still locked', async () => {
    await setGracePeriod(60);
    await chargedMarch();
    // March: Lock date 10/03 + 60 = Sun 09/05, last notice Thu 06/05.
    await ticks(
      '2027-03-13 09:00',
      '2027-03-17 09:00',
      '2027-04-01 00:05',
      '2027-04-01 00:07',
      '2027-04-15 09:00',
      '2027-04-17 09:00',
      '2027-05-01 00:05',
      '2027-05-01 00:07',
      '2027-05-06 09:00',
      '2027-05-09 00:00',
    );
    expect(await schedulingState()).toEqual(lockedSince('2027-05-09 00:00'));
    at('2027-05-10 10:00');

    const preview = await waiveCommand({
      waiver: waiver(),
      church: SLUG,
      month: '2027-04',
      confirm: false,
    });
    expect(preview).toContain('Lock: locked.');
    expect(preview).toContain(
      'Will be waived; another Bill is overdue, so the Lock stays.',
    );

    expect(await waive('2027-04')).toBe(
      NAMED +
        'Bill 2027-04 waived: R$ 99.00. Another Bill is still overdue: any Lock stays.',
    );
    expect(await schedulingState()).toEqual(lockedSince('2027-05-09 00:00'));
    expect(await lockLines()).toEqual(LOCK_BELLS);
  });

  it('a reopened Bill: paid Mon 08/03, refunded whole and learnt Mon 05/04, no live charge; waived Tue 06/04 with nothing to cancel', async () => {
    const { billId, chargeId } = await chargedMarch();
    const paid = await fake.confirm({ chargeId, paidOn: day('2027-03-08') });
    await learn('2027-03-08 10:00', paid.eventId);
    at('2027-04-05 09:00');
    const refund = await fake.refund({ chargeId });
    expect((await deliver(refund.eventId)).statusCode).toBe(200);
    at('2027-04-05 10:00');
    await processPaymentEvents.run();
    expect(await waiverStateOf(billId)).toEqual(UNPAID);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'refunded' },
    ]);
    at('2027-04-06 10:00');

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waive();
    });

    expect(output).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);
    expect(calls).toEqual([`find ${billId}`]);
    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect(await waivedBells()).toEqual(waivedBellsOf(billId, '2027-03-01'));
    expect(await waiverActions()).toEqual([
      await actionOf({ at: '2027-04-06 10:00', billId, month: MARCH }),
    ]);
  });

  it('no payer: a Bill issued with no Billing Profile and no charge is waived with nothing to cancel', async () => {
    await buildPaying();
    await withFinance();
    await ticks('2027-03-01 00:05', '2027-03-01 00:07');
    const billId = await billIdOf('2027-03-01');
    expect(await chargesOf(billId)).toEqual([]);
    at('2027-03-03 10:00');

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waive();
    });

    expect(output).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);
    expect(calls).toEqual([`find ${billId}`]);
    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect(await waiverActions()).toEqual([
      await actionOf({ at: '2027-03-03 10:00', billId, month: MARCH }),
    ]);
  });

  it('another provider: a charge of asaas with the fake configured, and a payable charge with BILLING_PROVIDER=off; exit 1, nothing written', async () => {
    const { billId, chargeId } = await chargedMarch();
    at('2027-03-03 10:00');
    const before = await writtenFor(billId);
    const providerOff = createCompositionRoot({ paymentProvider: null });

    expect(
      await waiveRefusal({
        waiver: providerOff.billWaiver,
        church: SLUG,
        month: MARCH,
      }),
    ).toBe(
      'Charge belongs to fake; configured provider is off. Nothing changed.',
    );

    await db
      .update(charge)
      .set({ provider: 'asaas' })
      .where(eq(charge.reference, chargeId));
    let refusal = '';
    const calls = await providerCallsOf(async () => {
      refusal = await waiveRefusal({
        waiver: waiver(),
        church: SLUG,
        month: MARCH,
      });
    });

    expect(refusal).toBe(
      'Charge belongs to asaas; configured provider is fake. Nothing changed.',
    );
    expect(calls).toEqual([]);
    expect(await writtenFor(billId)).toEqual(before);
    expect((await fake.getCharge({ chargeId }))?.state).toEqual({
      status: 'payable',
    });
  });

  it('during the Lock: the preview says the Church will be unlocked; waived Mon 29/03, unlocked at once with the Waiver bell and the unlock bell', async () => {
    const { billId } = await lockedMarch();
    at('2027-03-29 10:00');

    const preview = await waiveCommand({
      waiver: waiver(),
      church: SLUG,
      month: MARCH,
      confirm: false,
    });
    expect(preview).toContain(
      'Bill 2027-03: R$ 99.00, unpaid, due 2027-03-10, overdue: yes.',
    );
    expect(preview).toContain('Lock: locked.');
    expect(preview).toContain('Will be waived; Church will be unlocked.');

    expect(await waive()).toBe(
      `${NAMED}Bill 2027-03 waived: R$ 99.00. Church unlocked.`,
    );

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
    expect(await waivedBells()).toEqual(waivedBellsOf(billId, '2027-03-01'));
  });

  it('a Lock that still waits: asked Sun 31/01 21:45 during the vigil, waived 23:00; the waiting Lock dropped, only the Waiver bell, and February billed in full', async () => {
    await chargedJanuaryFrom16th();
    await buildVigil();
    for (let date = 17; date <= 29; date += 1) {
      await tick(`2027-01-${date} 09:00`);
    }
    await tick('2027-01-31 21:45');
    expect(await schedulingState()).toEqual({
      ...UNLOCKED_ON,
      lockRequestedAt: dateAt('2027-01-31 21:45'),
    });
    const januaryId = await billIdOf('2027-01-01');
    at('2027-01-31 23:00');

    const preview = await waiveCommand({
      waiver: waiver(),
      church: SLUG,
      month: '2027-01',
      confirm: false,
    });
    expect(preview).toContain('Lock: a Lock waits.');
    expect(preview).toContain('Will be waived; Church will be unlocked.');

    expect(await waive('2027-01')).toBe(
      `${NAMED}Bill 2027-01 waived: R$ 99.00.`,
    );

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual([]);
    expect(await waivedBells()).toEqual(waivedBellsOf(januaryId, '2027-01-01'));
    await ticks('2027-02-01 00:00', '2027-02-01 01:30');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      totalCentavos: 9900,
      lines: [
        expect.objectContaining({
          firstDay: '2027-02-01',
          lastDay: '2027-02-28',
          amountCentavos: 9900,
        }),
      ],
    });
  });

  it('one of two overdue, Grace Period 60: March waived Mon 19/04 leaves April overdue; the preview claims no unlock, Modules still refused, the banner names April, and March sends nothing more', async () => {
    await setGracePeriod(60);
    const { billId: marchId } = await chargedMarch();
    await ticks(
      '2027-03-13 09:00',
      '2027-03-17 09:00',
      '2027-04-01 00:05',
      '2027-04-01 00:07',
      '2027-04-15 09:00',
      '2027-04-17 09:00',
    );
    const aprilId = await billIdOf('2027-04-01');
    expect(await billFor(CHURCH, day('2027-04-01'))).toMatchObject({
      dueOn: '2027-04-10',
      totalCentavos: 9900,
    });
    at('2027-04-19 10:00');

    const preview = await waiveCommand({
      waiver: waiver(),
      church: SLUG,
      month: MARCH,
      confirm: false,
    });
    expect(preview).toContain('overdue: yes.');
    expect(preview).toContain('Lock: none.');
    expect(preview).toContain('Will be waived.');
    expect(preview).not.toContain('unlocked');

    expect(await waive()).toBe(
      NAMED +
        'Bill 2027-03 waived: R$ 99.00. Another Bill is still overdue: any Lock stays.',
    );

    const standing = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: '/billing/standing',
    });
    expect(standing.json().overdueBills).toEqual([
      expect.objectContaining({
        billId: aprilId,
        month: '2027-04-01',
        firstNoticeOn: '2027-04-15',
        lockOn: '2027-06-09',
      }),
    ]);
    await db
      .update(churchModule)
      .set({ isOn: false, changedAt: dateAt('2027-04-19 10:00') })
      .where(
        and(
          eq(churchModule.churchId, CHURCH),
          eq(churchModule.module, 'scheduling'),
        ),
      );
    const turnedOn = await change({
      as: OWNER,
      church: CHURCH,
      changes: [{ module: 'scheduling', isOn: true }],
    });
    expect(turnedOn.statusCode).toBe(409);
    expect(turnedOn.json().error).toBe('BILL_OVERDUE');

    const marchNotices = async () =>
      (await queued('bill_overdue')).filter(
        ({ data }) => data.billId === marchId,
      );
    const sentForMarch = await marchNotices();
    await ticks('2027-05-06 09:00', '2027-05-09 00:00');
    expect(await marchNotices()).toEqual(sentForMarch);
  });

  it('an automatic turn-off waiting: locked Thu 25/03, the turn-off asked Thu 01/04 00:00 waits for a block until 01:30; waived 00:45, cancelled and unlocked, and May bills April in full: R$ 198,00', async () => {
    await lockedMarch();
    await buildServedBlock({
      start: '2027-03-31 23:00',
      end: '2027-04-01 01:30',
      servedMinutes: 0,
    });
    await tick('2027-04-01 00:00');
    expect((await schedulingState()).offKind).toBe('automatic');
    at('2027-04-01 00:45');

    expect(await waive()).toBe(
      `${NAMED}Bill 2027-03 waived: R$ 99.00. Church unlocked.`,
    );

    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    await ticks('2027-04-01 01:30', '2027-05-01 00:00');
    expect(await schedulingState()).toEqual(UNLOCKED_ON);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...UNLOCK_BELLS].toSorted(),
    );
    expect(await billFor(CHURCH, day('2027-05-01'))).toMatchObject({
      totalCentavos: 19800,
      lines: [
        expect.objectContaining({
          firstDay: '2027-04-01',
          lastDay: '2027-04-30',
          amountCentavos: 9900,
        }),
        expect.objectContaining({
          firstDay: '2027-05-01',
          lastDay: '2027-05-31',
          amountCentavos: 9900,
        }),
      ],
    });
  });

  it('after the automatic turn-off: waived Mon 05/04, Escala stays off with no unlock bell and no debt reminder; on again Tue 06/04, May bills R$ 82,50 + R$ 99,00 = R$ 181,50', async () => {
    await lockedMarch();
    await buildServedBlock({
      start: '2027-03-31 23:00',
      end: '2027-04-01 01:30',
      servedMinutes: 0,
    });
    await ticks('2027-04-01 00:00', '2027-04-01 01:30');
    expect(await schedulingState()).toEqual(OFF);
    at('2027-04-05 10:00');

    expect(await waive()).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);

    expect(await schedulingState()).toEqual(OFF);
    expect(await lockLines()).toEqual(
      [...LOCK_BELLS, ...AUTOMATIC_OFF_BELLS].toSorted(),
    );
    at('2027-04-06 10:00');
    const on = await change({
      as: OWNER,
      church: CHURCH,
      changes: [{ module: 'scheduling', isOn: true }],
    });
    expect(on.statusCode).toBe(200);
    await ticks('2027-05-01 00:00', '2027-05-01 09:00');
    expect(
      await db
        .select({ month: debtReminder.month })
        .from(debtReminder)
        // list-order: one Church, at most one row a month
        .where(eq(debtReminder.churchId, CHURCH)),
    ).toEqual([]);
    expect(await billFor(CHURCH, day('2027-05-01'))).toMatchObject({
      totalCentavos: 18150,
      lines: [
        expect.objectContaining({
          kind: 'pro-rated',
          firstDay: '2027-04-06',
          lastDay: '2027-04-30',
          amountCentavos: 8250,
        }),
        expect.objectContaining({
          kind: 'full',
          firstDay: '2027-05-01',
          lastDay: '2027-05-31',
          amountCentavos: 9900,
        }),
      ],
    });
  });
});

/** March charged at the provider, but its create's answer never reached us: no row of ours. */
async function lostMarch() {
  let chargeId = '';
  await buildPaying();
  await withFinance();
  at('2027-02-20 10:00');
  await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
  steerable.steer('createCharge', async (input) => {
    ({ chargeId } = await fake.createCharge(input));
    throw new Error('Planted: the answer was lost.');
  });
  await ticks('2027-03-01 00:05', '2027-03-01 00:07');
  const billId = await billIdOf('2027-03-01');
  expect(chargeId).not.toBe('');
  expect(await chargesOf(billId)).toEqual([]);
  at('2027-03-03 10:00');
  return { billId, chargeId };
}

describe('operator waive on a charge the provider has and we never stored (#1919)', () => {
  it("finds and cancels it, naming it in the record, and leaves another Bill's and another Church's alone", async () => {
    const { billId, chargeId } = await lostMarch();
    const others = [];
    for (const [churchId, reference] of [
      [CHURCH, 'b111c0de-0000-4000-8000-000000000001'],
      [
        'c5555555-1919-4555-8555-555555555555',
        'b111c0de-0000-4000-8000-000000000002',
      ],
    ] as const) {
      const { customer } = await fake.ensureCustomer({
        churchId: ChurchId.from(churchId),
        customer: null,
        payer: { name: 'Igreja Outra', document: '11222333000181' },
      });
      others.push(
        await fake.createCharge({
          customer,
          reference,
          amountCents: 9900,
          dueDay: day('2027-03-10'),
        }),
      );
    }

    let output = '';
    const calls = await providerCallsOf(async () => {
      output = await waive();
    });

    expect(output).toBe(`${NAMED}Bill 2027-03 waived: R$ 99.00.`);
    expect(calls).toEqual([`find ${billId}`, `cancel ${chargeId}`]);
    expect((await fake.getCharge({ chargeId }))?.state).toEqual({
      status: 'cancelled',
    });
    for (const other of others) {
      expect(await fake.getCharge({ chargeId: other.chargeId })).toEqual(other);
    }
    expect(await waiverStateOf(billId)).toEqual(FORGIVEN);
    expect(await waiverActions()).toEqual([
      await actionOf({
        at: '2027-03-03 10:00',
        billId,
        month: MARCH,
        chargeId,
      }),
    ]);
  });

  it('already paid: exit 1, the payment kept and the Bill paid, not waived', async () => {
    const { billId, chargeId } = await lostMarch();
    await fake.confirm({ chargeId, paidOn: day('2027-03-03') });

    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: MARCH }),
    ).toBe('Bill was already paid; not waived.');

    expect(await waiverStateOf(billId)).toEqual({
      status: 'paid',
      forgivenReason: null,
    });
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'paid' },
    ]);
    expect(await waiverActions()).toEqual([]);
    expect(await waivedBells()).toEqual([]);
  });

  it('the provider down at the lookup: exit 1 "Nothing changed. Run it again." with the cause; nothing written', async () => {
    const { billId, chargeId } = await lostMarch();
    const before = await writtenFor(billId);
    steerable.steer('findLiveCharge', async () => {
      throw new Error('The provider is down');
    });

    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: MARCH }),
    ).toBe('Nothing changed. Run it again.\nCause: The provider is down');

    expect(await writtenFor(billId)).toEqual(before);
    expect((await fake.getCharge({ chargeId }))?.state).toEqual({
      status: 'payable',
    });
  });

  it('the commit failing after its cancel: "Not waived: the charge is cancelled …", the Bill unpaid and nothing recorded', async () => {
    const { billId, chargeId } = await lostMarch();
    const before = await writtenFor(billId);
    vi.spyOn(
      DrizzleOperatorActionRepository.prototype,
      'record',
    ).mockRejectedValueOnce(
      new Error('Planted: the record cannot be written.'),
    );

    expect(
      await waiveRefusal({ waiver: waiver(), church: SLUG, month: MARCH }),
    ).toBe(
      'Not waived: the charge is cancelled, and the Bill stays unpaid and gets a new charge. Run it again once the cause is fixed.\nCause: Planted: the record cannot be written.',
    );

    expect((await fake.getCharge({ chargeId }))?.state).toEqual({
      status: 'cancelled',
    });
    expect(await writtenFor(billId)).toEqual(before);
  });
});
