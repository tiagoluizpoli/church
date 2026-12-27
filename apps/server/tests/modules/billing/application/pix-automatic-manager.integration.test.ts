import { describe, expect, it } from 'vitest';
import {
  ANOMALY_TAG,
  BILL_TAG,
  CHARGE_TAG,
} from '@/modules/billing/domain/errors/bill-payment-anomaly-error';
import { BILL_MONTH_TAG } from '@/modules/billing/domain/errors/bill-price-missing-error';
import {
  setUpOperator,
  waiveCommand,
  waiverStateOf,
} from '@/tests/test-support/bill-waiver';
import {
  APRIL,
  APRIL_TOTAL,
  CHURCH,
  chargesHarness,
  OWNER,
  SLUG,
} from '@/tests/test-support/charges-harness';
import { billStateOf, buildPayments } from '@/tests/test-support/payments';
import {
  attemptFailedEmails,
  authorizations,
  MAY,
  onlyAuthorization,
  pageOf,
  payableChargeOf,
  pixAutomaticSteps,
  queued,
  routedChargesOf,
  transactionalEmails,
} from '@/tests/test-support/pix-automatic';

// May's Bill is due on Monday 10 May 2027: see `pix-automatic.ts`.

const harness = chargesHarness({ billing: { pixAutomaticEnabled: true } });
const {
  fake,
  steerable,
  reporter,
  app,
  at,
  tick,
  billIdOf,
  chargedApril,
  deliver,
  anomalies,
} = harness;

const startAsOwner = () =>
  app().call({
    as: OWNER,
    church: CHURCH,
    method: 'POST',
    path: '/billing/pix-automatic',
  });

const pagarAgora = (billId: string) =>
  app().call({
    as: OWNER,
    church: CHURCH,
    method: 'GET',
    path: `/billing/bills/${billId}/payment`,
  });

/** Every notice an authorization's end or a fallback may queue. */
const stopNotices = async () => [
  ...(await queued('payment_method_stopped')),
  ...(await queued('pix_automatic_unavailable')),
];
const { startOnApril, deliverAuthorizationEvents, activeOnApril, chargedMay } =
  pixAutomaticSteps(harness);

/** The provider answers each charge with its page, as Asaas does. */
const steerPages = () =>
  steerable.steer('getPaymentInstructions', async (input) => ({
    ...(await fake.getPaymentInstructions(input)),
    cardPageUrl: pageOf(input.chargeId),
  }));

/** Refuses May's attempt and each retry, through D+6's, a tick after each. */
async function refuseEveryAttempt(chargeId: string) {
  at('2027-05-03 10:00');
  await fake.scheduleInstruction({ chargeId });
  for (const refusedOn of [
    '2027-05-10',
    '2027-05-11',
    '2027-05-13',
    '2027-05-16',
  ]) {
    at(`${refusedOn} 08:00`);
    await fake.refuseAttempt({ chargeId });
    await tick(`${refusedOn} 09:00`);
  }
}

describe('Pix Automático, with the setting on', () => {
  it('pays and activates with the first payment, the Bill never holding two payable charges', async () => {
    const { billId, started } = await startOnApril();

    expect(started).toMatchObject({ billId, totalCentavos: APRIL_TOTAL });
    expect(started.pix.copyPaste).not.toBe('');
    const [ordinary, first] = await routedChargesOf(billId);
    expect(ordinary).toMatchObject({ kind: 'ordinary', state: 'cancelled' });
    expect(first).toMatchObject({ kind: 'pix-automatic', state: 'payable' });
    expect((await onlyAuthorization()).state).toBe('pending');

    at('2027-04-02 11:00');
    await deliver(
      (await fake.confirm({ chargeId: first?.reference ?? '' })).eventId,
    );
    const { reference } = await onlyAuthorization();
    await deliverAuthorizationEvents(reference, '2027-04-02 11:02');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-02',
    });
    expect(await onlyAuthorization()).toMatchObject({ state: 'active' });
    expect(
      (await routedChargesOf(billId)).filter(
        ({ state }) => state === 'payable',
      ),
    ).toEqual([]);
  });

  it('charges the next monthly Bill through the active authorization, settling on its due day', async () => {
    const { authorization, monthly } = await chargedMay();

    expect(monthly).toMatchObject({
      kind: 'pix-automatic',
      authorizationId: authorization.id,
      failedAttempts: 0,
    });
    expect(await fake.getCharge({ chargeId: monthly.reference })).toMatchObject(
      { dueDay: '2027-05-10', state: { status: 'payable' } },
    );
    expect(await fake.getInstruction({ chargeId: monthly.reference })).toEqual({
      status: 'awaiting',
      attempt: 0,
      settlesOn: '2027-05-10',
    });
  });

  it('sends the billing email its Bill issued for a Pix Automático charge, though it has no boleto', async () => {
    steerPages();
    const { mayId, monthly } = await chargedMay();
    await tick('2027-05-01 08:00');

    expect(
      (await transactionalEmails('bill-issued')).filter(
        ({ billId }) => billId === mayId,
      ),
    ).toEqual([
      expect.objectContaining({ paymentUrl: pageOf(monthly.reference) }),
    ]);
  });

  it('falls back to an ordinary charge two business days before the due day, telling the billing contacts', async () => {
    const { mayId, monthly } = await chargedMay();

    await tick('2027-05-05 09:00');
    expect((await payableChargeOf(mayId)).reference).toBe(monthly.reference);

    await tick('2027-05-06 09:00');

    const [cancelled, ordinary] = await routedChargesOf(mayId);
    expect(cancelled).toMatchObject({
      reference: monthly.reference,
      state: 'cancelled',
    });
    expect(ordinary).toMatchObject({ kind: 'ordinary', state: 'payable' });
    expect(
      await fake.getCharge({ chargeId: ordinary?.reference ?? '' }),
    ).toMatchObject({ dueDay: '2027-05-10' });
    expect(await queued('pix_automatic_unavailable')).toEqual([
      { to: OWNER, data: expect.objectContaining({ dueOn: '2027-05-10' }) },
    ]);
    // Never twice: the fallen-back Bill stays ordinary.
    await tick('2027-05-06 11:00');
    expect(await routedChargesOf(mayId)).toHaveLength(2);
    expect(await queued('pix_automatic_unavailable')).toHaveLength(1);
  });

  it('tells nothing when the Bill is waived while its ordinary charge is created', async () => {
    const { mayId } = await chargedMay();
    await setUpOperator();
    steerable.steer('createCharge', async (input) => {
      const created = await fake.createCharge(input);
      // The Waiver commits before our side stores this charge.
      steerable.release('createCharge');
      await waiveCommand({
        waiver: app().root.billWaiver,
        church: SLUG,
        month: '2027-05',
      });
      return created;
    });

    await tick('2027-05-06 09:00');

    expect(await waiverStateOf(mayId)).toEqual({
      status: 'forgiven',
      forgivenReason: 'waived',
    });
    expect(await queued('pix_automatic_unavailable')).toEqual([]);
  });

  it('tells nothing when the Bill is paid while its ordinary charge is created', async () => {
    const { mayId } = await chargedMay();
    steerable.steer('createCharge', async (input) => {
      const created = await fake.createCharge(input);
      await fake.confirm({ chargeId: created.chargeId });
      return await fake.createCharge(input);
    });

    await tick('2027-05-06 09:00');

    expect(await waiverStateOf(mayId)).toMatchObject({ status: 'paid' });
    expect(await queued('pix_automatic_unavailable')).toEqual([]);
  });

  it('leaves a scheduled attempt alone past the fallback day', async () => {
    const { mayId, monthly } = await chargedMay();
    at('2027-05-03 10:00');
    await fake.scheduleInstruction({ chargeId: monthly.reference });

    await tick('2027-05-06 09:00');

    expect((await payableChargeOf(mayId)).reference).toBe(monthly.reference);
    expect(await queued('pix_automatic_unavailable')).toEqual([]);
  });

  it('retries a refused attempt on D+1, D+3 and D+6, then charges the Bill as an ordinary charge', async () => {
    const { mayId, monthly } = await chargedMay();
    const chargeId = monthly.reference;
    steerPages();
    at('2027-05-03 10:00');
    await fake.scheduleInstruction({ chargeId });

    for (const [refusedOn, retryOn, attempt] of [
      ['2027-05-10', '2027-05-11', 1],
      ['2027-05-11', '2027-05-13', 2],
      ['2027-05-13', '2027-05-16', 3],
    ] as const) {
      at(`${refusedOn} 08:00`);
      await fake.refuseAttempt({ chargeId });
      await tick(`${refusedOn} 09:00`);

      expect(await fake.getInstruction({ chargeId })).toEqual({
        status: 'scheduled',
        attempt,
        settlesOn: retryOn,
      });
      expect(await payableChargeOf(mayId)).toMatchObject({
        reference: chargeId,
        failedAttempts: attempt,
      });
    }

    at('2027-05-16 08:00');
    await fake.refuseAttempt({ chargeId });
    await tick('2027-05-16 09:00');

    const [last, ordinary] = await routedChargesOf(mayId);
    expect(last).toMatchObject({
      reference: chargeId,
      state: 'cancelled',
      failedAttempts: 4,
    });
    expect(ordinary).toMatchObject({ kind: 'ordinary', state: 'payable' });
    // Each refused attempt told once; the last with the ordinary charge's page.
    expect(await attemptFailedEmails()).toEqual([
      {
        attemptedOn: '2027-05-10',
        nextAttemptOn: '2027-05-11',
        paymentUrl: null,
      },
      {
        attemptedOn: '2027-05-11',
        nextAttemptOn: '2027-05-13',
        paymentUrl: null,
      },
      {
        attemptedOn: '2027-05-13',
        nextAttemptOn: '2027-05-16',
        paymentUrl: null,
      },
      {
        attemptedOn: '2027-05-16',
        nextAttemptOn: null,
        paymentUrl: pageOf(ordinary?.reference ?? ''),
      },
    ]);
  });

  it('tells a refused attempt once when its retry fails and is asked again', async () => {
    const { mayId, monthly } = await chargedMay();
    const chargeId = monthly.reference;
    at('2027-05-03 10:00');
    await fake.scheduleInstruction({ chargeId });
    at('2027-05-10 08:00');
    await fake.refuseAttempt({ chargeId });
    steerable.steer('requestRetry', async () => {
      throw new Error('the provider is down');
    });

    await tick('2027-05-10 09:00');
    steerable.release('requestRetry');
    expect((await payableChargeOf(mayId)).failedAttempts).toBe(1);
    await tick('2027-05-10 11:00');

    expect((await payableChargeOf(mayId)).failedAttempts).toBe(1);
    expect(await fake.getInstruction({ chargeId })).toEqual({
      status: 'scheduled',
      attempt: 1,
      settlesOn: '2027-05-11',
    });
  });

  it.each([
    { reason: 'revoked', state: 'revoked', end: 'revokeAuthorization' },
    { reason: 'expired', state: 'expired', end: 'expireAuthorization' },
  ] as const)('goes back to Pix or boleto when the authorization is $reason, with the notice', async ({
    reason,
    state,
    end,
  }) => {
    const { authorization, mayId, monthly } = await chargedMay();
    at('2027-05-03 10:00');
    await fake[end]({ authorizationId: authorization.reference });

    await deliverAuthorizationEvents(
      authorization.reference,
      '2027-05-03 10:02',
    );

    expect(await onlyAuthorization()).toMatchObject({ state });
    const [ended, ordinary] = await routedChargesOf(mayId);
    expect(ended).toMatchObject({
      reference: monthly.reference,
      state: 'cancelled',
    });
    expect(ordinary).toMatchObject({ kind: 'ordinary', state: 'payable' });
    expect(await queued('payment_method_stopped')).toEqual([
      {
        to: OWNER,
        data: expect.objectContaining({ method: 'pix-automatic', reason }),
      },
    ]);
  });

  it('goes back to Pix or boleto when the bank refuses the pending authorization, with the notice', async () => {
    const { billId } = await startOnApril();
    const { reference } = await onlyAuthorization();
    at('2027-04-03 10:00');
    await fake.refuseAuthorization({ authorizationId: reference });

    await deliverAuthorizationEvents(reference, '2027-04-03 10:02');

    expect(await onlyAuthorization()).toMatchObject({ state: 'refused' });
    const charges = await routedChargesOf(billId);
    expect(charges.map(({ kind, state }) => `${kind} ${state}`)).toEqual([
      'ordinary cancelled',
      'pix-automatic cancelled',
      'ordinary payable',
    ]);
    expect(await queued('payment_method_stopped')).toEqual([
      {
        to: OWNER,
        data: expect.objectContaining({
          method: 'pix-automatic',
          reason: 'refused',
        }),
      },
    ]);
  });

  it('cancels at the Owner’s request without a notice, and charges the next Bill as an ordinary one', async () => {
    const { authorization } = await activeOnApril();
    at('2027-04-20 10:00');

    const response = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'DELETE',
      path: '/billing/pix-automatic',
    });

    expect(response.statusCode).toBe(204);
    expect(await onlyAuthorization()).toMatchObject({ state: 'cancelled' });
    expect(
      (
        await fake.getAuthorization({
          authorizationId: authorization.reference,
        })
      )?.status,
    ).toBe('cancelled');
    expect(await queued('payment_method_stopped')).toEqual([]);
    await tick('2027-05-01 00:05');
    await tick('2027-05-01 00:07');
    expect(await payableChargeOf(await billIdOf(MAY))).toMatchObject({
      kind: 'ordinary',
    });
  });

  it('keeps our own cancel as cancelled, untold, when the provider tells of it late', async () => {
    const { authorization } = await activeOnApril();
    const { reference } = authorization;
    at('2027-04-20 10:00');
    const response = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'DELETE',
      path: '/billing/pix-automatic',
    });
    expect(response.statusCode).toBe(204);
    const events = await fake.listAuthorizationEvents({
      authorizationId: reference,
    });
    expect(events.map(({ type }) => type)).toContain('authorization-cancelled');

    await deliverAuthorizationEvents(reference, '2027-04-20 10:02');

    expect(await onlyAuthorization()).toMatchObject({ state: 'cancelled' });
    expect(await stopNotices()).toEqual([]);
  });
});

describe('Pix Automático, at its edges', () => {
  it('ends a pending authorization of another Bill before starting one for the latest, never showing its QR code', async () => {
    const { billId: aprilId } = await startOnApril();
    const april = await onlyAuthorization();
    // Still pending on the 1st: May gets an ordinary charge.
    await tick('2027-05-01 00:05');
    await tick('2027-05-01 00:07');
    const mayId = await billIdOf(MAY);
    expect(await payableChargeOf(mayId)).toMatchObject({ kind: 'ordinary' });
    at('2027-05-02 10:00');

    const response = await startAsOwner();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ billId: mayId });
    const [ended, current] = await authorizations();
    expect(ended).toMatchObject({ id: april.id, state: 'cancelled' });
    expect(current?.state).toBe('pending');
    expect(
      (await fake.getAuthorization({ authorizationId: april.reference }))
        ?.status,
    ).toBe('cancelled');
    expect(
      (await routedChargesOf(aprilId)).map(
        ({ kind, state }) => `${kind} ${state}`,
      ),
    ).toEqual([
      'ordinary cancelled',
      'pix-automatic cancelled',
      'ordinary payable',
    ]);
    expect(await payableChargeOf(mayId)).toMatchObject({
      kind: 'pix-automatic',
      authorizationId: current?.id,
    });
    expect(await stopNotices()).toEqual([]);
  });

  it('answers no QR code when the provider names another Bill’s first payment, and undoes the authorization', async () => {
    const { billId } = await chargedApril();
    let answered = '';
    steerable.steer('createAuthorization', async (input) => {
      const created = await fake.createAuthorization({
        ...input,
        reference: 'b111c0de-1792-4000-8000-0000000000aa',
      });
      answered = created.authorization.authorizationId;
      return created;
    });
    at('2027-04-02 10:00');

    const response = await startAsOwner();

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: 'BILL_NOT_PAYABLE' });
    expect(await authorizations()).toEqual([]);
    expect(
      (await fake.getAuthorization({ authorizationId: answered }))?.status,
    ).toBe('cancelled');
    // Its ordinary charge went first; `billing.create-charges` charges it again.
    expect(
      (await routedChargesOf(billId)).map(
        ({ kind, state }) => `${kind} ${state}`,
      ),
    ).toEqual(['ordinary cancelled']);
  });

  it('keeps no first payment for another amount than the Bill’s, and reports it (#1551 final review S1)', async () => {
    const { billId } = await chargedApril();
    let answered = '';
    let first = '';
    steerable.steer('createAuthorization', async (input) => {
      const created = await fake.createAuthorization({
        ...input,
        amountCents: input.amountCents - 100,
      });
      answered = created.authorization.authorizationId;
      first = created.firstCharge.chargeId;
      return created;
    });
    at('2027-04-02 10:00');

    const response = await startAsOwner();

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: 'BILL_NOT_PAYABLE' });
    expect(await authorizations()).toEqual([]);
    expect(
      (await fake.getAuthorization({ authorizationId: answered }))?.status,
    ).toBe('cancelled');
    expect(
      (await routedChargesOf(billId)).map(
        ({ kind, state }) => `${kind} ${state}`,
      ),
    ).toEqual(['ordinary cancelled']);
    expect(
      anomalies().map(({ anomaly, chargeReference }) => ({
        anomaly,
        chargeReference,
      })),
    ).toEqual([{ anomaly: 'other-amount', chargeReference: first }]);
    expect(reporter.reports.map(({ tags }) => tags)).toEqual([
      {
        [BILL_TAG]: billId,
        [CHARGE_TAG]: first,
        [BILL_MONTH_TAG]: APRIL,
        [ANOMALY_TAG]: 'other-amount',
      },
    ]);
  });

  it('keeps the first payment Pix Automático when billing.create-charges stored it in between', async () => {
    const { billId } = await chargedApril();
    steerable.steer('createAuthorization', async (input) => {
      const created = await fake.createAuthorization(input);
      // The Bill has no payable charge here: the job charges it, and the
      // provider answers the first payment by the Bill's reference.
      await buildPayments({
        provider: steerable.provider,
        errorReporter: reporter,
      })
        .jobs.find(({ name }) => name === 'billing.create-charges')
        ?.run();
      return created;
    });
    at('2027-04-02 10:00');

    expect((await startAsOwner()).statusCode).toBe(200);

    const { id } = await onlyAuthorization();
    expect(await payableChargeOf(billId)).toMatchObject({
      kind: 'pix-automatic',
      authorizationId: id,
    });
  });

  it('gives Pagar agora no boleto for a Pix Automático charge, and never replaces it', async () => {
    const { mayId, monthly } = await chargedMay();
    at('2027-05-04 10:00');

    const response = await pagarAgora(mayId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ billId: mayId, boleto: null });
    expect(response.json().pix.copyPaste).not.toBe('');
    expect(await payableChargeOf(mayId)).toMatchObject({
      reference: monthly.reference,
      kind: 'pix-automatic',
    });
  });

  it('tells Pix Automático won’t pay even when the ordinary charge can’t be created, then charges it later', async () => {
    const { mayId, monthly } = await chargedMay();
    steerable.steer('createCharge', async () => {
      throw new Error('The provider is down.');
    });

    await tick('2027-05-06 09:00');

    expect(await routedChargesOf(mayId)).toEqual([
      expect.objectContaining({
        reference: monthly.reference,
        state: 'cancelled',
      }),
    ]);
    expect(await queued('pix_automatic_unavailable')).toHaveLength(1);
    steerable.release('createCharge');
    await tick('2027-05-06 11:00');
    expect(await payableChargeOf(mayId)).toMatchObject({ kind: 'ordinary' });
    expect(await queued('pix_automatic_unavailable')).toHaveLength(1);
  });

  it('still tells the last refused attempt when every retry request failed', async () => {
    const { mayId, monthly } = await chargedMay();
    const chargeId = monthly.reference;
    at('2027-05-03 10:00');
    await fake.scheduleInstruction({ chargeId });
    at('2027-05-10 08:00');
    await fake.refuseAttempt({ chargeId });
    steerable.steer('requestRetry', async () => {
      throw new Error('The provider is down.');
    });

    for (const refusedOn of ['2027-05-10', '2027-05-11', '2027-05-13']) {
      await tick(`${refusedOn} 09:00`);
      expect((await payableChargeOf(mayId)).failedAttempts).toBe(1);
    }
    await tick('2027-05-16 09:00');

    const [last, ordinary] = await routedChargesOf(mayId);
    expect(last).toMatchObject({ state: 'cancelled', failedAttempts: 4 });
    expect(ordinary).toMatchObject({ kind: 'ordinary', state: 'payable' });
    // The first refusal's notice, then exactly one last one.
    expect(await attemptFailedEmails()).toEqual([
      {
        attemptedOn: '2027-05-10',
        nextAttemptOn: '2027-05-11',
        paymentUrl: null,
      },
      {
        attemptedOn: '2027-05-10',
        nextAttemptOn: null,
        // The fake's page of the ordinary charge that took over.
        paymentUrl: `https://payments.fake.invalid/charges/${ordinary?.reference}`,
      },
    ]);
  });

  it('tells the last refused attempt with no page when the ordinary charge can’t be created', async () => {
    const { mayId, monthly } = await chargedMay();
    steerPages();
    steerable.steer('createCharge', async () => {
      throw new Error('The provider is down.');
    });

    await refuseEveryAttempt(monthly.reference);

    expect(await routedChargesOf(mayId)).toEqual([
      expect.objectContaining({ state: 'cancelled', failedAttempts: 4 }),
    ]);
    expect((await attemptFailedEmails()).at(-1)).toEqual({
      attemptedOn: '2027-05-16',
      nextAttemptOn: null,
      paymentUrl: null,
    });
    steerable.release('createCharge');
    await tick('2027-05-16 11:00');
    expect(await payableChargeOf(mayId)).toMatchObject({ kind: 'ordinary' });
    expect(await attemptFailedEmails()).toHaveLength(4);
  });

  it('replaces, untold, a charge left behind an authorization our cancel ended', async () => {
    const { mayId, monthly } = await chargedMay();
    steerable.steer('cancelCharge', async () => {
      throw new Error('The provider is down.');
    });
    at('2027-05-03 10:00');

    const response = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'DELETE',
      path: '/billing/pix-automatic',
    });

    expect(response.statusCode).toBe(500);
    expect(await onlyAuthorization()).toMatchObject({ state: 'cancelled' });
    expect(await payableChargeOf(mayId)).toMatchObject({
      reference: monthly.reference,
    });
    steerable.release('cancelCharge');
    await tick('2027-05-03 11:00');
    expect(await payableChargeOf(mayId)).toMatchObject({ kind: 'ordinary' });
    expect(await stopNotices()).toEqual([]);
  });

  it('goes back to an ordinary charge, untold, when a pending authorization nobody paid expires', async () => {
    const { billId } = await startOnApril();
    const { reference } = await onlyAuthorization();
    at('2027-04-03 10:00');
    await fake.expireAuthorization({ authorizationId: reference });

    await deliverAuthorizationEvents(reference, '2027-04-03 10:02');

    expect(await onlyAuthorization()).toMatchObject({ state: 'expired' });
    expect(await payableChargeOf(billId)).toMatchObject({ kind: 'ordinary' });
    expect(await stopNotices()).toEqual([]);
  });
});
