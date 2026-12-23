import { randomUUID } from 'node:crypto';
import { pixAutomaticAuthorization } from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { buildBillChurch } from '@/tests/test-support/bills';
import {
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import { pixAutomaticSteps } from '@/tests/test-support/pix-automatic';

const harness = chargesHarness({ billing: { pixAutomaticEnabled: true } });
const { app, at, buildPaying } = harness;
const { startOnApril, activeOnApril } = pixAutomaticSteps(harness);

const OTHER_CHURCH = 'c4444444-1793-4444-8444-444444444444';
const OTHER_TRIAL_START = parseCalendarDay({ value: '2026-01-01' });

type KeptState = (typeof pixAutomaticAuthorization.$inferInsert)['state'];

interface KeepAuthorizationInput {
  state: KeptState;
  /** Its first payment had activated it. */
  wasActive: boolean;
  createdAt: string;
  churchId?: string;
}

/** An authorization kept as the row says, of the fake provider the app uses. */
async function keepAuthorization({
  state,
  wasActive,
  createdAt,
  churchId = CHURCH,
}: KeepAuthorizationInput) {
  const created = new Date(createdAt);
  const isLive = state === 'pending' || state === 'active';
  await db.insert(pixAutomaticAuthorization).values({
    churchId,
    provider: 'fake',
    reference: randomUUID(),
    state,
    createdAt: created,
    activatedAt: wasActive ? created : null,
    endedAt: isLive ? null : created,
  });
}

async function readBilling() {
  const response = await app().call({
    as: OWNER,
    church: CHURCH,
    method: 'GET',
    path: '/billing',
  });
  expect(response.statusCode).toBe(200);
  const { paymentMethod, pixAutomatic } = response.json();
  return { paymentMethod, pixAutomatic };
}

describe('getBilling’s Pix Automático, with the setting on', () => {
  it('reads not set up with no authorization, paid by Pix or boleto', async () => {
    await buildPaying();

    expect(await readBilling()).toEqual({
      paymentMethod: 'pix-or-boleto-monthly',
      pixAutomatic: 'not-set-up',
    });
  });

  it('reads pending once Pagar e ativar answered its QR code', async () => {
    await startOnApril();

    expect(await readBilling()).toEqual({
      paymentMethod: 'pix-or-boleto-monthly',
      pixAutomatic: 'pending',
    });
  });

  it('reads active, the payment method Pix Automático, once its first payment is in', async () => {
    await activeOnApril();

    expect(await readBilling()).toEqual({
      paymentMethod: 'pix-automatic',
      pixAutomatic: 'active',
    });
  });

  it('reads not set up again after our own cancel of an active one', async () => {
    await activeOnApril();
    at('2027-04-20 10:00');
    const cancelled = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'DELETE',
      path: '/billing/pix-automatic',
    });
    expect(cancelled.statusCode).toBe(204);

    expect(await readBilling()).toEqual({
      paymentMethod: 'pix-or-boleto-monthly',
      pixAutomatic: 'not-set-up',
    });
  });

  it.each([
    { state: 'cancelled', wasActive: false, shown: 'not-set-up' },
    { state: 'expired', wasActive: false, shown: 'not-set-up' },
    { state: 'revoked', wasActive: false, shown: 'not-set-up' },
    { state: 'refused', wasActive: false, shown: 'stopped' },
    { state: 'expired', wasActive: true, shown: 'stopped' },
    { state: 'revoked', wasActive: true, shown: 'stopped' },
  ] as const)('reads $shown for a latest authorization $state (activated: $wasActive)', async ({
    state,
    wasActive,
    shown,
  }) => {
    await buildPaying();
    await keepAuthorization({
      state,
      wasActive,
      createdAt: '2027-04-02T13:00:00.000Z',
    });

    expect(await readBilling()).toEqual({
      paymentMethod: 'pix-or-boleto-monthly',
      pixAutomatic: shown,
    });
  });

  it('reads only the latest authorization: a cancel after a refusal is not set up', async () => {
    await buildPaying();
    await keepAuthorization({
      state: 'refused',
      wasActive: false,
      createdAt: '2027-03-02T13:00:00.000Z',
    });
    await keepAuthorization({
      state: 'cancelled',
      wasActive: true,
      createdAt: '2027-04-02T13:00:00.000Z',
    });

    expect((await readBilling()).pixAutomatic).toBe('not-set-up');
  });

  it('never reads another Church’s authorization', async () => {
    await buildPaying();
    await buildBillChurch({
      id: OTHER_CHURCH,
      slug: 'charges-b',
      trialStartDay: OTHER_TRIAL_START,
    });
    await keepAuthorization({
      state: 'active',
      wasActive: true,
      createdAt: '2027-04-02T13:00:00.000Z',
      churchId: OTHER_CHURCH,
    });

    expect(await readBilling()).toEqual({
      paymentMethod: 'pix-or-boleto-monthly',
      pixAutomatic: 'not-set-up',
    });
  });
});
