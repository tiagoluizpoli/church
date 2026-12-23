import { describe, expect, it } from 'vitest';
import {
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import { chargesOf } from '@/tests/test-support/payments';
import { authorizations } from '@/tests/test-support/pix-automatic';

// The app's own settings: Pix Automático stays off until ticket 12 (#1796).
const { app, at, chargedApril } = chargesHarness();

describe('Pix Automático over HTTP, with the setting off', () => {
  it('refuses the Owner both start and cancel, the Bill keeping its ordinary charge', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-02 10:00');

    for (const method of ['POST', 'DELETE'] as const) {
      const response = await app().call({
        as: OWNER,
        church: CHURCH,
        method,
        path: '/billing/pix-automatic',
      });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ error: 'PIX_AUTOMATIC_OFF' });
    }
    expect(await authorizations()).toEqual([]);
    expect(await chargesOf(billId)).toEqual([
      { reference: chargeId, state: 'payable' },
    ]);
  });
});
