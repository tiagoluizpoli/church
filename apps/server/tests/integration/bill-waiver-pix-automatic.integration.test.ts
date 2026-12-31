import { beforeEach, describe, expect, it } from 'vitest';
import {
  setUpOperator,
  waiveCommand,
  waiverStateOf,
} from '@/tests/test-support/bill-waiver';
import { chargesHarness, SLUG } from '@/tests/test-support/charges-harness';
import { chargesOf } from '@/tests/test-support/payments';
import { pixAutomaticSteps } from '@/tests/test-support/pix-automatic';

// Spec #1554 table A: a Pix Automático charge with its debit scheduled
// (#1792). May's Bill is a whole month of Escala at R$ 99: 9900 centavos.

const harness = chargesHarness({ billing: { pixAutomaticEnabled: true } });
const { fake, app, at } = harness;
const { chargedMay } = pixAutomaticSteps(harness);

beforeEach(async () => {
  await setUpOperator();
});

describe('operator waive on a Pix Automático charge (spec #1554)', () => {
  it('cancels the charge and stops its scheduled debit', async () => {
    const { mayId, monthly } = await chargedMay();
    const chargeId = monthly.reference;
    at('2027-05-03 10:00');
    await fake.scheduleInstruction({ chargeId });

    const output = await waiveCommand({
      waiver: app().root.billWaiver,
      church: SLUG,
      month: '2027-05',
    });

    expect(output).toBe(
      `Church: ${SLUG} (${SLUG}).\nBill 2027-05 waived: R$ 99.00.`,
    );
    expect(await waiverStateOf(mayId)).toEqual({
      status: 'forgiven',
      forgivenReason: 'waived',
    });
    expect(await chargesOf(mayId)).toEqual([
      { reference: chargeId, state: 'cancelled' },
    ]);
    expect((await fake.getCharge({ chargeId }))?.state).toEqual({
      status: 'cancelled',
    });
    expect(await fake.getInstruction({ chargeId })).toMatchObject({
      status: 'cancelled',
    });
  });
});
