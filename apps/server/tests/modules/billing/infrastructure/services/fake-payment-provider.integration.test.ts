import { randomUUID } from 'node:crypto';
import {
  addCalendarDays,
  type CalendarDay,
  now,
  parseCalendarDay,
  parseInstant,
  setTestClock,
  today,
} from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FakePaymentPolicy } from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';
import { PaymentProviderError } from '@/modules/billing/domain/errors/payment-provider-error';
import { DbFakePaymentProvider } from '@/modules/billing/infrastructure/services/fake-payment-provider';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { describePaymentProviderContract } from '@/tests/modules/billing/domain/contracts/infrastructure/payment-provider.contract';

const POLICY: FakePaymentPolicy = {
  minimumChargeCents: 500,
  boletoValidityDays: 365,
};

/** 12:00 in São Paulo, so the provider's day is the 15th whatever the runner's zone. */
const NOON_IN_SAO_PAULO = parseInstant({ value: '2027-03-15T15:00:00Z' });

function providerToday(): CalendarDay {
  return today({ instant: now(), timeZone: 'America/Sao_Paulo' });
}

let fake: DbFakePaymentProvider;

describePaymentProviderContract({
  name: 'fake',
  subject: {
    setUp: async () => {
      await truncateAll();
      setTestClock({ instant: NOON_IN_SAO_PAULO });
      fake = new DbFakePaymentProvider({ db: testDb, policy: POLICY });
      return fake;
    },
    enabledNotices: (input) => fake.listEnabledNotices(input),
    pay: async (input) => {
      await fake.confirm(input);
    },
    refund: async (input) => {
      await fake.refund(input);
    },
    latestWebhook: async (input) => {
      const events = await fake.listEvents(input);
      const latest = events.at(-1);
      if (!latest) throw new Error('the fake emitted no event');
      return { headers: {}, body: { eventId: latest.eventId } };
    },
    forgedWebhook: () => ({ headers: {}, body: { eventId: randomUUID() } }),
    today: providerToday,
    scheduleInstruction: async (input) => {
      await fake.scheduleInstruction(input);
    },
    refuseAttempt: async (input) => {
      await fake.refuseAttempt(input);
    },
    revokeAuthorization: async (input) => {
      await fake.revokeAuthorization(input);
    },
    latestAuthorizationWebhook: async (input) => {
      const latest = (await fake.listAuthorizationEvents(input)).at(-1);
      if (!latest) throw new Error('the fake emitted no authorization event');
      return { headers: {}, body: { eventId: latest.eventId } };
    },
  },
});

const CHURCH = ChurchId.from('c0ffee00-0000-4000-8000-000000000002');
const PAYER = { name: 'Igreja Fake', document: '11222333000181' };
const BILL = 'b111c0de-0000-4000-8000-0000000000f1';
const DUE_DAY = parseCalendarDay({ value: '2027-03-20' });

interface CreateInput {
  provider: DbFakePaymentProvider;
  amountCents?: number;
}

async function chargeOnce({ provider, amountCents = 10_000 }: CreateInput) {
  const { customer } = await provider.ensureCustomer({
    churchId: CHURCH,
    customer: null,
    payer: PAYER,
  });
  return await provider.createCharge({
    customer,
    reference: BILL,
    amountCents,
    dueDay: DUE_DAY,
  });
}

interface RefusalInput {
  call: Promise<unknown>;
}

async function refusalOf({ call }: RefusalInput): Promise<string> {
  try {
    await call;
  } catch (error) {
    if (error instanceof PaymentProviderError) return error.refusal;
    throw error;
  }
  throw new Error('expected the fake to refuse');
}

describe('the fake payment provider', () => {
  let provider: DbFakePaymentProvider;

  beforeEach(async () => {
    await truncateAll();
    setTestClock({ instant: NOON_IN_SAO_PAULO });
    provider = new DbFakePaymentProvider({ db: testDb, policy: POLICY });
  });

  it('takes the minimum and the boleto validity it is configured with', async () => {
    const configured = new DbFakePaymentProvider({
      db: testDb,
      policy: { minimumChargeCents: 1234, boletoValidityDays: 30 },
    });
    expect(configured.minimumChargeCents()).toBe(1234);
    expect(
      await refusalOf({
        call: chargeOnce({ provider: configured, amountCents: 1233 }),
      }),
    ).toBe('below-minimum');

    const { chargeId } = await chargeOnce({
      provider: configured,
      amountCents: 1234,
    });
    const { boleto } = await configured.getPaymentInstructions({ chargeId });
    expect(boleto?.validUntil).toBe(
      addCalendarDays({ day: DUE_DAY, days: 30 }),
    );
  });

  it('gives an ordinary and a Pix-only charge a card page that never resolves', async () => {
    const { chargeId } = await chargeOnce({ provider });
    const { customer } = await provider.ensureCustomer({
      churchId: CHURCH,
      customer: null,
      payer: PAYER,
    });
    const { firstCharge } = await provider.createAuthorization({
      customer,
      contractId: 'fakecontract1',
      reference: randomUUID(),
      amountCents: 10_000,
      startDay: DUE_DAY,
    });

    for (const id of [chargeId, firstCharge.chargeId]) {
      const { cardPageUrl } = await provider.getPaymentInstructions({
        chargeId: id,
      });
      expect(cardPageUrl).toBe(`https://payments.fake.invalid/charges/${id}`);
    }
  });

  it('keeps a declined charge payable and tells of the decline', async () => {
    const { chargeId } = await chargeOnce({ provider });

    const declined = await provider.decline({ chargeId });

    expect(declined.type).toBe('declined');
    expect((await provider.getCharge({ chargeId }))?.state).toEqual({
      status: 'payable',
    });
  });

  it('refunds in part, keeping the charge paid in part, then the rest', async () => {
    const { chargeId } = await chargeOnce({ provider });
    await provider.confirm({ chargeId });

    const part = await provider.refund({ chargeId, amountCents: 4_000 });
    expect(part.type).toBe('partially-refunded');
    expect((await provider.getCharge({ chargeId }))?.state).toEqual({
      status: 'refunded',
      paidOn: '2027-03-15',
      refundedOn: '2027-03-15',
      refundedCents: 4_000,
      whole: false,
    });

    const rest = await provider.refund({ chargeId });
    expect(rest.type).toBe('refunded');
    expect((await provider.getCharge({ chargeId }))?.state).toEqual({
      status: 'refunded',
      paidOn: '2027-03-15',
      refundedOn: '2027-03-15',
      refundedCents: 10_000,
      whole: true,
    });
    expect(
      await refusalOf({ call: provider.refund({ chargeId, amountCents: 1 }) }),
    ).toBe('invalid-request');
  });

  it('takes a chargeback request, keeping the charge paid, then loses it', async () => {
    const { chargeId } = await chargeOnce({ provider });
    await provider.confirm({ chargeId });

    await provider.requestChargeback({ chargeId });
    expect((await provider.getCharge({ chargeId }))?.state).toEqual({
      status: 'chargeback-requested',
      paidOn: '2027-03-15',
    });

    setTestClock({ instant: parseInstant({ value: '2027-04-02T15:00:00Z' }) });
    await provider.loseChargeback({ chargeId });
    expect((await provider.getCharge({ chargeId }))?.state).toEqual({
      status: 'chargeback-lost',
      paidOn: '2027-03-15',
      lostOn: '2027-04-02',
    });
    expect(
      (await provider.listEvents({ chargeId })).map(({ type }) => type),
    ).toEqual(['confirmed', 'chargeback-requested', 'chargeback-lost']);
  });

  it('clears a boleto paid before its cancel: the cancelled charge is paid, and only a cancelled one', async () => {
    const { chargeId } = await chargeOnce({ provider });
    expect(
      await refusalOf({ call: provider.clearCancelledBoleto({ chargeId }) }),
    ).toBe('wrong-state');
    await provider.cancelCharge({ chargeId });

    const cleared = await provider.clearCancelledBoleto({
      chargeId,
      paidOn: parseCalendarDay({ value: '2027-03-12' }),
    });

    expect(cleared.type).toBe('confirmed');
    expect((await provider.getCharge({ chargeId }))?.state).toEqual({
      status: 'paid',
      paidOn: '2027-03-12',
    });
  });

  it('refuses a control on a charge in the wrong state', async () => {
    const { chargeId } = await chargeOnce({ provider });
    expect(await refusalOf({ call: provider.refund({ chargeId }) })).toBe(
      'wrong-state',
    );
    expect(
      await refusalOf({ call: provider.loseChargeback({ chargeId }) }),
    ).toBe('wrong-state');
    await provider.cancelCharge({ chargeId });
    expect(await refusalOf({ call: provider.confirm({ chargeId }) })).toBe(
      'wrong-state',
    );
  });

  it("finds the Church's charge due in a month", async () => {
    const created = await chargeOnce({ provider });
    const march = parseCalendarDay({ value: '2027-03-01' });
    const april = parseCalendarDay({ value: '2027-04-01' });

    expect(
      await provider.findChargeOfMonth({ churchId: CHURCH, month: march }),
    ).toEqual(created);
    expect(
      await provider.findChargeOfMonth({ churchId: CHURCH, month: april }),
    ).toBeNull();
  });

  // Moved from the contract (Kit, 2026-12-22): `changedSince` is only a lower
  // bound there; the fake's filter is exact.
  it('lists nothing changed after the asked day', async () => {
    const { chargeId } = await chargeOnce({ provider });
    await provider.confirm({ chargeId });
    const tomorrow = addCalendarDays({ day: providerToday(), days: 1 });
    expect(
      await provider.findChangedCharges({
        statuses: ['paid'],
        changedSince: tomorrow,
        cursor: null,
        limit: 100,
      }),
    ).toEqual({ charges: [], nextCursor: null });
  });

  it('refuses a cursor it never answered', async () => {
    expect(
      await refusalOf({
        call: provider.findChangedCharges({
          statuses: ['paid'],
          changedSince: providerToday(),
          cursor: '3',
          limit: 10,
        }),
      }),
    ).toBe('invalid-request');
  });

  it('answers the same charge while it is refunded in part, a new one once refunded whole', async () => {
    const first = await chargeOnce({ provider });
    await provider.confirm({ chargeId: first.chargeId });
    await provider.refund({ chargeId: first.chargeId, amountCents: 4_000 });
    expect((await chargeOnce({ provider })).chargeId).toBe(first.chargeId);

    await provider.refund({ chargeId: first.chargeId });
    const next = await chargeOnce({ provider });
    expect(next.chargeId).not.toBe(first.chargeId);
    expect(next.state).toEqual({ status: 'payable' });
  });

  it('charges a Bill anew once its chargeback was lost', async () => {
    const first = await chargeOnce({ provider });
    await provider.confirm({ chargeId: first.chargeId });
    await provider.requestChargeback({ chargeId: first.chargeId });
    expect((await chargeOnce({ provider })).chargeId).toBe(first.chargeId);

    await provider.loseChargeback({ chargeId: first.chargeId });
    expect((await chargeOnce({ provider })).chargeId).not.toBe(first.chargeId);
  });

  it('refuses a webhook body that carries no event id', async () => {
    expect(
      await provider.parseWebhook({ headers: {}, body: { id: 'evt_1' } }),
    ).toEqual({ outcome: 'refused', reason: 'malformed' });
  });
});
