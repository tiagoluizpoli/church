import { charge, outboxMessage, pixAutomaticAuthorization } from '@church/db';
import { asc, eq } from 'drizzle-orm';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  CHURCH,
  type chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';

// May 2027's Bill is due on Monday the 10th. Its Pix Automático charge
// needs two business days ahead, so it falls back from Thursday the 6th.
// Its retries are D+1, D+3 and D+6: the 11th, the 13th and the 16th.

export const MAY = '2027-05-01';

/** The Church's authorizations as we keep them, oldest first. */
export async function authorizations() {
  return await db
    .select({
      id: pixAutomaticAuthorization.id,
      reference: pixAutomaticAuthorization.reference,
      state: pixAutomaticAuthorization.state,
    })
    .from(pixAutomaticAuthorization)
    .where(eq(pixAutomaticAuthorization.churchId, CHURCH))
    .orderBy(
      asc(pixAutomaticAuthorization.createdAt),
      asc(pixAutomaticAuthorization.id),
    );
}

export async function onlyAuthorization() {
  const [only, ...others] = await authorizations();
  if (!only || others.length > 0) {
    throw new Error('expected the Church to have one authorization');
  }
  return only;
}

/** The Bill's charges with their route, oldest first. */
export async function routedChargesOf(billId: string) {
  return await db
    .select({
      reference: charge.reference,
      state: charge.state,
      kind: charge.kind,
      authorizationId: charge.authorizationId,
      failedAttempts: charge.failedAttempts,
    })
    .from(charge)
    .where(eq(charge.billId, billId))
    .orderBy(asc(charge.createdAt), asc(charge.id));
}

/** The Bill's one payable charge; a failure when it has none or two. */
export async function payableChargeOf(billId: string) {
  const payable = (await routedChargesOf(billId)).filter(
    ({ state }) => state === 'payable',
  );
  const [only] = payable;
  if (!only || payable.length !== 1) {
    throw new Error(`Bill ${billId} has ${payable.length} payable charges`);
  }
  return only;
}

interface QueuedNotice {
  kind: string;
  to: { userId: string };
  data: Record<string, unknown>;
}

/** The notices queued of one kind, as whom each is to and its data. */
export async function queued(kind: string) {
  const rows = await db
    .select({ payload: outboxMessage.payload })
    .from(outboxMessage)
    .orderBy(asc(outboxMessage.createdAt), asc(outboxMessage.id));
  return rows
    .map(({ payload }) => payload as QueuedNotice)
    .filter((notice) => notice.kind === kind)
    .map(({ to, data }) => ({ to: to.userId, data }));
}

/** The billing email's Transactional emails of one notice queued so far, in order. */
export async function transactionalEmails(notice: string) {
  const rows = await db
    .select({ payload: outboxMessage.payload })
    .from(outboxMessage)
    .where(eq(outboxMessage.kind, 'billing.transactional'))
    .orderBy(asc(outboxMessage.createdAt), asc(outboxMessage.id));
  return rows
    .map(({ payload }) => payload as Record<string, unknown>)
    .filter((payload) => payload.notice === notice);
}

/**
 * The billing email's "payment attempt failed" emails queued so far, in
 * order: the attempt each tells of, the next one and the page it carries.
 */
export async function attemptFailedEmails() {
  return (await transactionalEmails('payment-attempt-failed')).map(
    ({ attemptedOn, nextAttemptOn, paymentUrl }) => ({
      attemptedOn,
      nextAttemptOn,
      paymentUrl,
    }),
  );
}

/** The provider's page of a charge, as Asaas has one (the fake has none). */
export const pageOf = (reference: string) =>
  `https://pay.example.test/${reference}`;

type ChargesHarness = ReturnType<typeof chargesHarness>;

/**
 * The steps of Pix Automático on the charges harness's Church: turned on
 * for April's Bill, activated by paying it, then May charged through it.
 */
export function pixAutomaticSteps({
  fake,
  app,
  at,
  tick,
  billIdOf,
  chargedApril,
  deliver,
}: ChargesHarness) {
  /** The Owner turns Pix Automático on for April's unpaid Bill. */
  async function startOnApril() {
    const { billId } = await chargedApril();
    at('2027-04-02 10:00');
    const response = await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'POST',
      path: '/billing/pix-automatic',
    });
    if (response.statusCode !== 200) {
      throw new Error(`Pix Automático not started: ${response.body}`);
    }
    return { billId, started: response.json() };
  }

  /** Each of the authorization's events delivered, then a tick to apply them. */
  async function deliverAuthorizationEvents(
    reference: string,
    wallClock: string,
  ) {
    for (const { eventId } of await fake.listAuthorizationEvents({
      authorizationId: reference,
    })) {
      await deliver(eventId);
    }
    await tick(wallClock);
  }

  /** April paid by Pix Automático's first payment: the authorization active. */
  async function activeOnApril() {
    const { billId } = await startOnApril();
    const first = await payableChargeOf(billId);
    at('2027-04-02 11:00');
    await deliver((await fake.confirm({ chargeId: first.reference })).eventId);
    const authorization = await onlyAuthorization();
    await deliverAuthorizationEvents(
      authorization.reference,
      '2027-04-02 11:02',
    );
    return { aprilId: billId, authorization };
  }

  /** May's Bill, issued and charged on the 1st through the authorization. */
  async function chargedMay() {
    const active = await activeOnApril();
    await tick('2027-05-01 00:05');
    await tick('2027-05-01 00:07');
    const mayId = await billIdOf(MAY);
    return { ...active, mayId, monthly: await payableChargeOf(mayId) };
  }

  return {
    startOnApril,
    deliverAuthorizationEvents,
    activeOnApril,
    chargedMay,
  };
}
