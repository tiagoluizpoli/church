import { pixAutomaticAuthorization } from '@church/db';
import { describe, expect, it } from 'vitest';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import { chargesOf } from '@/tests/test-support/payments';
import { authorizations } from '@/tests/test-support/pix-automatic';

// The app's own settings: Pix Automático stays off until ticket 12 (#1796).
const { app, at, buildPaying, chargedApril } = chargesHarness();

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

  it('gives getBilling no Pix Automático state, even with an active authorization kept', async () => {
    await buildPaying();
    const created = new Date('2027-04-02T13:00:00.000Z');
    await db.insert(pixAutomaticAuthorization).values({
      churchId: CHURCH,
      provider: 'fake',
      reference: 'kept-from-before-the-setting-went-off',
      state: 'active',
      createdAt: created,
      activatedAt: created,
    });

    const response = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: '/billing',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      paymentMethod: 'pix-or-boleto-monthly',
      pixAutomatic: null,
    });
  });
});
