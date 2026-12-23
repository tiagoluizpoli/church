import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import {
  APRIL,
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  billStateOf,
  buildPayments,
  chargesOf,
  historyOf,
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
  chargedApril,
  deliver,
} = chargesHarness();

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
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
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
