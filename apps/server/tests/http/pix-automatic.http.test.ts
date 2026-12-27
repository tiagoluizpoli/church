import { describe, expect, it } from 'vitest';
import { ensurePlatformOperator } from '@/scripts/ensure-platform-operator';
import { testDb } from '@/tests/integration/repositories/setup';
import {
  CHURCH,
  chargesHarness,
  OWNER,
  SLUG,
} from '@/tests/test-support/charges-harness';
import { buildPerson } from '@/tests/test-support/church-modules';
import {
  authorizations,
  pixAutomaticSteps,
  queued,
} from '@/tests/test-support/pix-automatic';

const harness = chargesHarness({ billing: { pixAutomaticEnabled: true } });
const { app, at, tick, chargedApril } = harness;
const { activeOnApril, startOnApril } = pixAutomaticSteps(harness);

const ADMIN = `${SLUG}-admin`;
const RECEIVER = `${SLUG}-pat`;

const callAs = (as: string, method: 'POST' | 'DELETE') =>
  app().call({ as, church: CHURCH, method, path: '/billing/pix-automatic' });

/** The Owner hands the Church to Pat, and the transfer completes a day later. */
async function transferToPat() {
  await buildPerson({ key: RECEIVER, church: CHURCH });
  at('2027-04-10 10:00');
  const started = await app().call({
    as: OWNER,
    church: CHURCH,
    method: 'POST',
    path: `/people/m-${RECEIVER}/ownership-transfer`,
  });
  expect(started.statusCode).toBe(201);
  await tick('2027-04-11 11:00');
}

describe('Pix Automático over HTTP, with the setting on', () => {
  it('refuses an Admin both start and cancel, changing nothing', async () => {
    await chargedApril();
    at('2027-04-02 10:00');

    for (const method of ['POST', 'DELETE'] as const) {
      const response = await callAs(ADMIN, method);
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ error: 'FORBIDDEN' });
    }
    expect(await authorizations()).toEqual([]);
  });

  it('refuses a second start while the authorization is active', async () => {
    await activeOnApril();

    const response = await callAs(OWNER, 'POST');

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: 'PIX_AUTOMATIC_ACTIVE' });
  });

  it('answers the same QR code when asked again while pending', async () => {
    const { started } = await startOnApril();

    const again = await callAs(OWNER, 'POST');

    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(started);
    expect(await authorizations()).toHaveLength(1);
  });

  it('tells the new Owner after a transfer that Pix Automático is on file', async () => {
    await activeOnApril();

    await transferToPat();

    expect(await queued('payment_method_on_file')).toEqual([
      {
        to: RECEIVER,
        data: expect.objectContaining({ method: 'pix-automatic' }),
      },
    ]);
  });

  it('tells the new Owner the same after the Platform Operator reassigns the Church', async () => {
    await activeOnApril();
    await buildPerson({ key: RECEIVER, church: CHURCH });
    const operator = await ensurePlatformOperator({ db: testDb });

    const outcome = await app().root.ownerReassigner.reassign({
      church: SLUG,
      email: `${RECEIVER}@modules.test`,
      operatorId: operator.id,
      reason: 'Test: a new Owner',
      confirm: true,
    });

    expect(outcome.kind).toBe('done');
    expect(await queued('payment_method_on_file')).toEqual([
      {
        to: RECEIVER,
        data: expect.objectContaining({ method: 'pix-automatic' }),
      },
    ]);
  });

  it('tells the new Owner nothing after a transfer when no authorization is active', async () => {
    await startOnApril();

    await transferToPat();

    expect(await queued('payment_method_on_file')).toEqual([]);
  });
});
