import { bill } from '@church/db';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  APRIL,
  APRIL_TOTAL,
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  billStateOf,
  chargesOf,
  PAYER_DOCUMENT_DIGITS,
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
  jobReports,
  buildPaying,
  billIdOf,
  chargedApril,
} = chargesHarness();

describe('billing.create-charges', () => {
  it('charges an issued Bill with a payer once, due on our due day', async () => {
    const { billId, chargeId } = await chargedApril();

    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'payable' },
    ]);
    expect(await fake.getCharge({ chargeId })).toMatchObject({
      reference: billId,
      amountCents: APRIL_TOTAL,
      dueDay: '2027-04-10',
      state: { status: 'payable' },
    });
    await tick('2027-04-01 00:09');
    expect(await chargesOf(billId)).toHaveLength(1);
  });

  it('charges a late payer’s Bill due today, the later of today and the 10th (Q3)', async () => {
    await buildPaying();
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    const billId = await billIdOf(APRIL);
    expect(await chargesOf(billId)).toEqual([]);

    at('2027-04-20 09:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await tick('2027-04-20 09:02');

    const [stored] = await chargesOf(billId);
    expect(stored?.state).toBe('payable');
    expect(
      await fake.getCharge({ chargeId: stored?.reference ?? '' }),
    ).toMatchObject({ amountCents: APRIL_TOTAL, dueDay: '2027-04-20' });
  });

  it('backs off while the provider is down, reports the 5th failure once, then charges', async () => {
    const logged: unknown[] = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => {
        logged.push(args);
      });
    }
    steerable.steer('createCharge', async () => {
      throw new Error('The provider is down.');
    });
    await buildPaying();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await tick('2027-04-01 00:05');
    const billId = await billIdOf(APRIL);

    // The 1st to 4th failures of billing.create-charges, a minute's backoff apart.
    for (const wallClock of ['00:07', '00:09', '00:11', '00:13']) {
      await tick(`2027-04-01 ${wallClock}`);
    }
    expect(jobReports('billing.create-charges')).toEqual([]);
    await tick('2027-04-01 00:15');
    expect(jobReports('billing.create-charges')).toHaveLength(1);
    await tick('2027-04-01 00:17');
    expect(jobReports('billing.create-charges')).toHaveLength(1);
    expect(await chargesOf(billId)).toEqual([]);

    steerable.release('createCharge');
    await tick('2027-04-01 00:19');
    expect(await chargesOf(billId)).toHaveLength(1);

    // No log line or report holds the payer's CNPJ, in any form.
    const said = JSON.stringify([logged, app().logLines, reporter.reports]);
    expect(said).not.toContain(PAYER_DOCUMENT_DIGITS);
    expect(said).not.toContain(PAYER_PROFILE.document);
  });

  it('cancels a new charge of a Bill waived while the provider answered (#1554 rule 3)', async () => {
    await buildPaying();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    // The Platform Operator waives the Bill while its charge is being created.
    steerable.steer('createCharge', async (input) => {
      const created = await fake.createCharge(input);
      await db
        .update(bill)
        .set({ status: 'forgiven', forgivenReason: 'waived' })
        .where(eq(bill.id, input.reference));
      return created;
    });

    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    const billId = await billIdOf(APRIL);

    const [stored] = await chargesOf(billId);
    expect(stored?.state).toBe('cancelled');
    expect(
      (await fake.getCharge({ chargeId: stored?.reference ?? '' }))?.state,
    ).toEqual({ status: 'cancelled' });
    expect(await billStateOf(billId)).toMatchObject({ status: 'forgiven' });
  });
});
