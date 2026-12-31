import {
  addCalendarDays,
  type CalendarDay,
  parseInstant,
  setTestClock,
} from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  PaymentProvider,
  ProviderCharge,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { PaymentProviderError } from '@/modules/billing/domain/errors/payment-provider-error';
import { AsaasClient } from '@/modules/billing/infrastructure/services/asaas-client';
import {
  ASAAS_BOLETO_VALIDITY_DAYS,
  ASAAS_MINIMUM_CHARGE_CENTS,
  AsaasPaymentProvider,
} from '@/modules/billing/infrastructure/services/asaas-payment-provider';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { describePaymentProviderContract } from '@/tests/modules/billing/domain/contracts/infrastructure/payment-provider.contract';
import {
  AsaasDocsServer,
  type AsaasDocsServerOptions,
  DOCS_API_KEY,
  DOCS_WEBHOOK_TOKEN,
} from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import { DOC_REPLIES } from '@/tests/modules/billing/infrastructure/services/asaas-replies';
import { NOTIFICATIONS } from '@/tests/modules/billing/infrastructure/services/asaas-replies/notification.reply';
import { webhookEventReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/webhook-event.reply';

/** 12:00 in São Paulo, so Asaas's day is the 15th whatever the runner's zone. */
const NOON_IN_SAO_PAULO = parseInstant({ value: '2027-03-15T15:00:00Z' });

function providerFor(server: AsaasDocsServer): AsaasPaymentProvider {
  return new AsaasPaymentProvider({
    client: new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http }),
    webhookToken: DOCS_WEBHOOK_TOKEN,
  });
}

let contractServer: AsaasDocsServer;

describePaymentProviderContract({
  name: 'asaas, on replies recorded from its sandbox',
  subject: {
    setUp: async () => {
      setTestClock({ instant: NOON_IN_SAO_PAULO });
      contractServer = new AsaasDocsServer();
      return providerFor(contractServer);
    },
    enabledNotices: async ({ customer }) =>
      contractServer.enabledNotices(customer),
    pay: async ({ chargeId }) => contractServer.pay(chargeId),
    refund: async ({ chargeId }) => contractServer.refund(chargeId),
    latestWebhook: async ({ chargeId }) =>
      contractServer.latestWebhook(chargeId),
    forgedWebhook: () => ({
      headers: { 'asaas-access-token': 'a-token-asaas-never-had' },
      body: { ...webhookEventReply.body, payment: { id: 'pay_000000000001' } },
    }),
    today: () => contractServer.today(),
    scheduleInstruction: async ({ chargeId }) =>
      contractServer.scheduleInstruction(chargeId),
    refuseAttempt: async ({ chargeId }) =>
      contractServer.refuseAttempt(chargeId),
    revokeAuthorization: async ({ authorizationId }) =>
      contractServer.endAuthorization(authorizationId, 'CANCELLED'),
    latestAuthorizationWebhook: async ({ authorizationId }) =>
      contractServer.latestAuthorizationWebhook(authorizationId),
  },
});

const CHURCH = ChurchId.from('c0ffee00-0000-4000-8000-0000000000a1');
const PAYER = { name: 'Igreja Asaas', document: '11222333000181' };
const BILL = 'b111c0de-0000-4000-8000-0000000000a1';

/** Fields a customer body must never carry (https://docs.asaas.com/reference/criar-novo-cliente). */
const CONTACT_FIELDS = [
  'email',
  'phone',
  'mobilePhone',
  'address',
  'addressNumber',
  'complement',
  'province',
  'postalCode',
  'additionalEmails',
];

async function refusalOf(call: Promise<unknown>): Promise<string> {
  try {
    await call;
  } catch (error) {
    if (error instanceof PaymentProviderError) return error.refusal;
    throw error;
  }
  throw new Error('expected the adapter to refuse');
}

describe('AsaasPaymentProvider', () => {
  let server: AsaasDocsServer;
  let provider: PaymentProvider;
  let dueDay: CalendarDay;

  function start(options: AsaasDocsServerOptions = {}): void {
    server = new AsaasDocsServer(options);
    provider = providerFor(server);
  }

  beforeEach(() => {
    setTestClock({ instant: NOON_IN_SAO_PAULO });
    start();
    dueDay = addCalendarDays({ day: server.today(), days: 5 });
  });

  async function customer(): Promise<string> {
    const ensured = await provider.ensureCustomer({
      churchId: CHURCH,
      customer: null,
      payer: PAYER,
    });
    return ensured.customer;
  }

  async function charge(owner?: string) {
    return await provider.createCharge({
      customer: owner ?? (await customer()),
      reference: BILL,
      amountCents: 12_345,
      dueDay,
    });
  }

  const requestsTo = (method: string, path: RegExp) =>
    server.requests.filter(
      (request) => request.method === method && path.test(request.path),
    );

  describe('the customer', () => {
    it('sends only name, cpfCnpj, notificationDisabled and the Church as externalReference, on create and update', async () => {
      const first = await customer();
      await provider.ensureCustomer({
        churchId: CHURCH,
        customer: first,
        payer: PAYER,
      });

      const bodies = [
        ...requestsTo('POST', /^\/customers$/),
        ...requestsTo('PUT', /^\/customers\/[^/]+$/),
      ].map(({ body }) => body);
      expect(bodies).toHaveLength(2);
      for (const body of bodies) {
        expect(body).toEqual({
          name: PAYER.name,
          cpfCnpj: PAYER.document,
          notificationDisabled: true,
          externalReference: CHURCH,
        });
      }
    });

    it("finds the Church's customer after a create that timed out, and never creates a second", async () => {
      server.timeOutTheNextCustomerCreate();
      await expect(customer()).rejects.toThrow();

      const retried = await customer();

      expect(server.customersOf(CHURCH)).toEqual([retried]);
      expect(requestsTo('POST', /^\/customers$/)).toHaveLength(1);
      expect(server.enabledNotices(retried)).toEqual([]);
    });

    it("sends no email, phone or address in any request of a charge's life", async () => {
      const created = await charge();
      const { chargeId } = created;
      await provider.getPaymentInstructions({ chargeId });
      server.pay(chargeId);
      await provider.getCharge({ chargeId });
      await provider.cancelCharge({ chargeId });
      await provider.deleteCustomer({ customer: created.customer });

      for (const { body } of server.requests) {
        for (const field of CONTACT_FIELDS) {
          expect(body ?? {}).not.toHaveProperty(field);
        }
      }
    });

    it('switches off every notice, one Asaas left a channel on included, before the charge is created', async () => {
      start({ noticeLeftOn: 'PAYMENT_DUEDATE_WARNING' });
      const owner = await customer();
      await charge(owner);

      const create = server.requests.findIndex(
        ({ method, path }) => method === 'POST' && path === '/payments',
      );
      const lastSwitchOff = server.requests.findLastIndex(
        ({ method, path }) =>
          method === 'PUT' && path.startsWith('/notifications/'),
      );
      expect(server.requests[create]?.noticesOnAtRequest[owner]).toEqual([]);
      expect(
        requestsTo('PUT', /^\/notifications\/[^/]+$/).map(({ body }) => body),
      ).toEqual(NOTIFICATIONS.map(() => ({ enabled: false })));
      expect(lastSwitchOff).toBeLessThan(create);
    });

    it('is refused when a notice stays on, so no charge follows', async () => {
      start({ noticeLeftOn: 'PAYMENT_DUEDATE_WARNING', noticeStaysOn: true });
      expect(
        await refusalOf(
          provider.ensureCustomer({
            churchId: CHURCH,
            customer: null,
            payer: PAYER,
          }),
        ),
      ).toBe('notices-still-on');
    });
  });

  describe('a charge', () => {
    it('is created for the payer to choose the method, referenced by the Bill', async () => {
      await charge();
      const [create] = requestsTo('POST', /^\/payments$/);
      expect(create?.body).toMatchObject({
        billingType: 'UNDEFINED',
        externalReference: BILL,
        value: 123.45,
        dueDate: dueDay,
        daysAfterDueDateToRegistrationCancellation: ASAAS_BOLETO_VALIDITY_DAYS,
      });
    });

    it('is found by its reference after a create that timed out, and never created twice', async () => {
      const owner = await customer();
      server.timeOutTheNextCreate();
      await expect(charge(owner)).rejects.toThrow();

      const retried = await charge(owner);

      expect(server.chargesOf(BILL)).toEqual([retried.chargeId]);
      expect(requestsTo('POST', /^\/payments$/)).toHaveLength(1);
      expect(retried.state).toEqual({ status: 'payable' });
    });

    it('reads RECEIVED_IN_CASH and CONFIRMED as paid', async () => {
      const owner = await customer();
      const inCash = await charge(owner);
      server.pay(inCash.chargeId, 'RECEIVED_IN_CASH');
      const confirmed = await provider.createCharge({
        customer: owner,
        reference: 'b111c0de-0000-4000-8000-0000000000a2',
        amountCents: ASAAS_MINIMUM_CHARGE_CENTS,
        dueDay,
      });
      server.pay(confirmed.chargeId, 'CONFIRMED');

      for (const { chargeId } of [inCash, confirmed]) {
        expect((await provider.getCharge({ chargeId }))?.state).toEqual({
          status: 'paid',
          paidOn: server.today(),
        });
      }
    });

    it.each([
      ['PIX', 'RECEIVED', 'pix'],
      ['BOLETO', 'CONFIRMED', 'boleto'],
      ['CREDIT_CARD', 'CONFIRMED', 'card'],
      // Never guessed: the type as created, one we don't know, and money taken by hand.
      ['UNDEFINED', 'RECEIVED', null],
      ['TRANSFER', 'RECEIVED', null],
      ['BOLETO', 'RECEIVED_IN_CASH', null],
    ])('reads what a charge was paid with: %s, %s', async (type, status, paidWith) => {
      const { chargeId } = await charge();
      expect((await provider.getCharge({ chargeId }))?.paidWith).toBeNull();
      server.pay(chargeId, status, type);

      expect((await provider.getCharge({ chargeId }))?.paidWith).toBe(paidWith);
    });

    it("reads a part refunded as refunded in part, still the Bill's live charge", async () => {
      const first = await charge();
      server.pay(first.chargeId);
      server.refund(first.chargeId, 10);

      expect(
        (await provider.getCharge({ chargeId: first.chargeId }))?.state,
      ).toEqual({
        status: 'refunded',
        paidOn: server.today(),
        refundedOn: server.today(),
        refundedCents: 1_000,
        whole: false,
      });
      expect((await charge(first.customer)).chargeId).toBe(first.chargeId);
    });

    it('reads a chargeback requested, and a lost one as refunded whole on no day', async () => {
      const { chargeId } = await charge();
      server.pay(chargeId);
      server.requestChargeback(chargeId);
      expect((await provider.getCharge({ chargeId }))?.state).toEqual({
        status: 'chargeback-requested',
        paidOn: server.today(),
      });

      server.loseChargeback(chargeId);
      const lost = {
        status: 'refunded',
        paidOn: server.today(),
        refundedOn: null,
        refundedCents: 12_345,
        whole: true,
      };
      expect((await provider.getCharge({ chargeId }))?.state).toEqual(lost);

      // Read again the next day: Asaas names no day, so none is invented.
      setTestClock({
        instant: parseInstant({ value: '2027-03-16T15:00:00Z' }),
      });
      expect((await provider.getCharge({ chargeId }))?.state).toEqual(lost);
    });
  });

  describe('changed charges', () => {
    it('walks every Asaas chargeback status, one list call each, with no day filter', async () => {
      const { chargeId } = await charge();
      server.pay(chargeId);
      server.requestChargeback(chargeId);

      const listed: string[] = [];
      let cursor: string | null = null;
      do {
        const page = await provider.findChangedCharges({
          statuses: ['chargeback-requested'],
          changedSince: server.today(),
          cursor,
          limit: 100,
        });
        listed.push(
          ...page.charges.map((listedCharge) => listedCharge.chargeId),
        );
        cursor = page.nextCursor;
      } while (cursor !== null);

      expect(listed).toEqual([chargeId]);
      const lists = requestsTo('GET', /^\/payments$/).filter(
        ({ query }) => query.status !== undefined,
      );
      expect(lists.map(({ query }) => query.status)).toEqual([
        'CHARGEBACK_REQUESTED',
        'CHARGEBACK_DISPUTE',
        'AWAITING_CHARGEBACK_REVERSAL',
      ]);
      for (const { query } of lists) {
        expect(Object.keys(query).sort()).toEqual([
          'limit',
          'offset',
          'status',
        ]);
      }
    });

    it('finds a part refunded with no webhook when refunded charges are asked', async () => {
      const partly = await charge();
      const { chargeId } = partly;
      server.pay(chargeId);
      server.refund(chargeId, 10);
      const paidOnly = await provider.createCharge({
        customer: partly.customer,
        reference: 'b111c0de-0000-4000-8000-0000000000a3',
        amountCents: ASAAS_MINIMUM_CHARGE_CENTS,
        dueDay,
      });
      server.pay(paidOnly.chargeId);

      const listed: ProviderCharge[] = [];
      let cursor: string | null = null;
      do {
        const page = await provider.findChangedCharges({
          statuses: ['refunded'],
          changedSince: server.today(),
          cursor,
          limit: 100,
        });
        listed.push(...page.charges);
        cursor = page.nextCursor;
      } while (cursor !== null);

      expect(listed.map((found) => found.chargeId)).toEqual([chargeId]);
      expect(listed[0]?.state).toMatchObject({
        status: 'refunded',
        whole: false,
      });
    });

    it('refuses a cursor it never answered', async () => {
      expect(
        await refusalOf(
          provider.findChangedCharges({
            statuses: ['refunded'],
            changedSince: server.today(),
            cursor: '7.0',
            limit: 10,
          }),
        ),
      ).toBe('invalid-request');
    });
  });

  describe('payment instructions', () => {
    it('gives the Pix code, the boleto line and PDF, and the invoice page for card', async () => {
      const { chargeId } = await charge();
      const instructions = await provider.getPaymentInstructions({ chargeId });
      expect(instructions).toEqual({
        pix: {
          copyPaste: expect.stringMatching(/^000201/),
          qrImagePngBase64: expect.stringMatching(/^iVBORw0KGgo/),
        },
        boleto: {
          line: '00190000090275928800021932978170187890000005000',
          pdfUrl: expect.stringMatching(
            /^https:\/\/sandbox\.asaas\.com\/b\/pdf\//,
          ),
          validUntil: addCalendarDays({
            day: dueDay,
            days: ASAAS_BOLETO_VALIDITY_DAYS,
          }),
        },
        cardPageUrl: expect.stringMatching(
          /^https:\/\/sandbox\.asaas\.com\/i\//,
        ),
      });
    });
  });

  describe('a webhook', () => {
    async function paidWebhook() {
      const { chargeId } = await charge();
      server.pay(chargeId);
      return { chargeId, webhook: server.latestWebhook(chargeId) };
    }

    it('names the event and the charge to read again', async () => {
      const { chargeId, webhook } = await paidWebhook();
      expect(await provider.parseWebhook(webhook)).toEqual({
        outcome: 'hint',
        hint: {
          eventId: webhook.body.id,
          type: 'PAYMENT_RECEIVED',
          target: { kind: 'charge', chargeId },
        },
      });
    });

    it.each([
      ['a wrong token', { 'asaas-access-token': `${DOCS_WEBHOOK_TOKEN}x` }],
      [
        'a token one character short',
        { 'asaas-access-token': DOCS_WEBHOOK_TOKEN.slice(0, -1) },
      ],
      ['no token', {}],
      [
        'the token twice',
        { 'asaas-access-token': [DOCS_WEBHOOK_TOKEN, DOCS_WEBHOOK_TOKEN] },
      ],
    ])('is refused as unauthentic with %s', async (_case, headers) => {
      const { webhook } = await paidWebhook();
      expect(await provider.parseWebhook({ ...webhook, headers })).toEqual({
        outcome: 'refused',
        reason: 'unauthentic',
      });
    });

    it('is refused as malformed when authentic but naming no charge', async () => {
      const { webhook } = await paidWebhook();
      expect(
        await provider.parseWebhook({
          ...webhook,
          body: { id: 'evt_1', event: 'PAYMENT_RECEIVED' },
        }),
      ).toEqual({ outcome: 'refused', reason: 'malformed' });
    });
  });

  it('sends every request to the sandbox with its key and a User-Agent', async () => {
    const { chargeId } = await charge();
    await provider.getPaymentInstructions({ chargeId });
    expect(server.requests.length).toBeGreaterThan(0);
    for (const { headers } of server.requests) {
      expect(headers.access_token).toBe(DOCS_API_KEY);
      expect(headers['user-agent']).not.toBe('');
    }
  });

  it('answers from replies that each name their documentation page', () => {
    for (const { pages } of DOC_REPLIES) {
      expect(pages.length).toBeGreaterThan(0);
      for (const page of pages) {
        expect(page).toMatch(
          /^https:\/\/docs\.asaas\.com\/(reference|docs)\/[^/]+$/,
        );
      }
    }
  });
});
