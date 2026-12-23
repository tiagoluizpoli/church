import { addMinutes, now } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { DrizzleChargeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-charge.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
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
} = chargesHarness();

describe('applying a charge read from the provider', () => {
  const applier = () =>
    buildPayments({ provider: steerable.provider, errorReporter: reporter })
      .paymentApplier;

  it('changes nothing for a read older than the one the charge holds (#1551 final review B4)', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await fake.confirm({ chargeId });
    // A read begun now, answered after the refund's.
    const olderAt = now();
    const older = await fake.getCharge({ chargeId });
    if (!older) throw new Error('April’s charge is not at the fake');
    at('2027-06-01 10:00');
    await fake.refund({ chargeId });
    const newerAt = now();
    const newer = await fake.getCharge({ chargeId });
    if (!newer) throw new Error('April’s charge is not at the fake');
    expect(await applier().apply({ charge: newer, readAt: newerAt })).toBe(
      'applied',
    );
    const history = await historyOf(billId);

    at('2027-06-01 10:01');
    const outcome = await applier().apply({ charge: older, readAt: olderAt });

    expect(outcome).toBe('stale');
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'refunded' },
    ]);
    expect(await historyOf(billId)).toEqual(history);
    expect(await billStateOf(billId)).toMatchObject({ status: 'unpaid' });
  });

  it('keeps an unknown charge of ours read as cancelled with when we learnt it, so it is read again', async () => {
    await buildPaying();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    let lost = '';
    steerable.steer('createCharge', async (input) => {
      lost = (await fake.createCharge(input)).chargeId;
      throw new Error('The answer was lost.');
    });
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    steerable.release('createCharge');
    const billId = await billIdOf(APRIL);
    at('2027-04-02 10:00');
    await fake.cancelCharge({ chargeId: lost });
    const readAt = now();
    const read = await fake.getCharge({ chargeId: lost });
    if (!read) throw new Error('The lost charge is not at the fake');

    expect(await applier().apply({ charge: read, readAt })).toBe('applied');

    expect(await chargesOf(billId)).toEqual([
      { reference: lost, state: 'cancelled' },
    ]);
    const listed = await new DrizzleChargeRepository({
      db,
    }).listCancelledCharges({
      provider: 'fake',
      since: addMinutes({ instant: readAt, minutes: -1 }),
      limit: 20,
    });
    expect(listed.map(({ reference }) => reference)).toEqual([lost]);
  });
});
