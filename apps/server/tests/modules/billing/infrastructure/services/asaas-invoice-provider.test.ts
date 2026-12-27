import {
  addMilliseconds,
  now,
  parseCalendarDay,
  parseInstant,
  setTestClock,
} from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import type { IssueInvoiceInput } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { InvoiceProviderError } from '@/modules/billing/domain/errors/invoice-provider-error';
import { AsaasClient } from '@/modules/billing/infrastructure/services/asaas-client';
import { AsaasInvoiceProvider } from '@/modules/billing/infrastructure/services/asaas-invoice-provider';
import { AsaasPaymentProvider } from '@/modules/billing/infrastructure/services/asaas-payment-provider';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { describeInvoiceProviderContract } from '@/tests/modules/billing/domain/contracts/infrastructure/invoice-provider.contract';
import {
  AsaasDocsServer,
  type AsaasDocsServerOptions,
  DOCS_API_KEY,
  DOCS_WEBHOOK_TOKEN,
} from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import {
  forbiddenReply,
  invalidDataReply,
  rateLimitReply,
  serverErrorReply,
  unauthorizedReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/errors.reply';
import { NOTIFICATIONS } from '@/tests/modules/billing/infrastructure/services/asaas-replies/notification.reply';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';

/** 23:30 on the 15th in São Paulo, already the 16th in UTC. */
const LATE_IN_SAO_PAULO = parseInstant({ value: '2027-03-16T02:30:00Z' });

function providerFor(server: AsaasDocsServer): AsaasInvoiceProvider {
  return new AsaasInvoiceProvider({
    client: new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http }),
  });
}

let contractServer: AsaasDocsServer;

describeInvoiceProviderContract({
  name: 'asaas, on replies copied from its documentation',
  subject: {
    setUp: async () => {
      setTestClock({ instant: LATE_IN_SAO_PAULO });
      contractServer = new AsaasDocsServer();
      return providerFor(contractServer);
    },
    today: () => contractServer.today(),
    authorise: async ({ invoiceId }) =>
      contractServer.invoices.move(invoiceId, 'AUTHORIZED'),
    refuse: async ({ invoiceId }) =>
      contractServer.invoices.move(invoiceId, 'ERROR'),
    finishCancellation: async ({ invoiceId }) =>
      contractServer.invoices.move(invoiceId, 'CANCELED'),
    denyCancellation: async ({ invoiceId }) =>
      contractServer.invoices.move(invoiceId, 'CANCELLATION_DENIED'),
  },
});

const REFERENCE = 'church-nfse-b1959000-0000-4000-8000-000000000001';
const BILL_CUSTOMER = 'church-nfse-payer-b1959000-0000-4000-8000-0000000000a1';
const OTHER_BILL_CUSTOMER =
  'church-nfse-payer-b1959000-0000-4000-8000-0000000000a2';
const CHURCH = ChurchId.from('c0ffee00-0000-4000-8000-000000001959');

/** Made up: no real person, document or address. */
const PAYER: IssueInvoiceInput['customer']['payer'] = {
  legalName: 'Igreja Inventada',
  documentType: 'cnpj',
  document: '11222333000181',
  address: {
    street: 'Rua Inventada',
    number: '10',
    complement: 'Sala 2',
    bairro: 'Centro',
    city: 'São Paulo',
    uf: 'SP',
    cep: '01001000',
  },
};
const OTHER_PAYER: typeof PAYER = {
  legalName: 'Ana Inventada',
  documentType: 'cpf',
  document: '52998224725',
  address: { ...PAYER.address, street: 'Rua da Ana', number: '7' },
};

const INVOICE: IssueInvoiceInput = {
  reference: REFERENCE,
  customer: { reference: BILL_CUSTOMER, customerId: null, payer: PAYER },
  amountCentavos: 9900,
  issueOn: parseCalendarDay({ value: '2027-03-15' }),
  description: 'Licença de uso do software — março/2027: Escala de Voluntários',
  observations: 'Fatura de março/2027',
  taxValues: MADE_UP_TAX_VALUES,
};

const thrownBy = async (call: Promise<unknown>): Promise<unknown> =>
  await call.then(
    () => expect.fail('expected the adapter to fail'),
    (error: unknown) => error,
  );

const refusalOf = async (call: Promise<unknown>) => {
  const error = await thrownBy(call);
  expect(error).toBeInstanceOf(InvoiceProviderError);
  return (error as InvoiceProviderError).refusal;
};

describe('AsaasInvoiceProvider', () => {
  let server: AsaasDocsServer;
  let provider: AsaasInvoiceProvider;

  const start = (options: AsaasDocsServerOptions = {}) => {
    server = new AsaasDocsServer(options);
    provider = providerFor(server);
  };

  beforeEach(() => {
    setTestClock({ instant: LATE_IN_SAO_PAULO });
    start();
  });

  const requestsTo = (method: string, path: RegExp) =>
    server.requests.filter(
      (request) => request.method === method && path.test(request.path),
    );
  const invoicesSent = () => requestsTo('POST', /^\/invoices$/);
  const byReference = () =>
    provider.list({ by: 'reference', reference: REFERENCE });

  describe('the issue request', () => {
    it('sends exactly the documented fields, R$ 99,00 as 99', async () => {
      const { customerId } = await provider.issue(INVOICE);

      expect(invoicesSent().map(({ body }) => body)).toEqual([
        {
          customer: customerId,
          externalReference: REFERENCE,
          serviceDescription:
            'Licença de uso do software — março/2027: Escala de Voluntários',
          observations: 'Fatura de março/2027',
          value: 99,
          deductions: 0,
          effectiveDate: '2027-03-15',
          // Made-up tax values, and the null rates left out.
          municipalServiceCode: 'MADE-UP-CODE',
          municipalServiceName: 'Made-up service',
          taxes: {
            retainIss: false,
            iss: 11.5,
            pis: 12.5,
            ir: 13.5,
            nbsCode: 'MADE-UP-NBS',
          },
        },
      ]);
    });

    it('sends every rate and code given, a rate of 0 too', async () => {
      await provider.issue({
        ...INVOICE,
        taxValues: {
          ...MADE_UP_TAX_VALUES,
          otherRates: { pis: 0, cofins: 21, csll: 22, inss: 23, ir: 24 },
          optionalCodes: {
            nbsCode: 'MADE-UP-1',
            taxSituationCode: 'MADE-UP-2',
            taxClassificationCode: 'MADE-UP-3',
            operationIndicatorCode: 'MADE-UP-4',
            federalServiceTaxCode: 'MADE-UP-5',
          },
        },
      });

      expect(invoicesSent()[0]?.body?.taxes).toEqual({
        retainIss: false,
        iss: 11.5,
        pis: 0,
        cofins: 21,
        csll: 22,
        inss: 23,
        ir: 24,
        nbsCode: 'MADE-UP-1',
        taxSituationCode: 'MADE-UP-2',
        taxClassificationCode: 'MADE-UP-3',
        operationIndicatorCode: 'MADE-UP-4',
        federalServiceTaxCode: 'MADE-UP-5',
      });
    });
  });

  describe('the payer', () => {
    it('is a customer with name, document and address, and no email or phone', async () => {
      await provider.issue(INVOICE);

      const sent = requestsTo('POST', /^\/customers$/).map(({ body }) => body);
      expect(sent).toEqual([
        {
          name: 'Igreja Inventada',
          cpfCnpj: '11222333000181',
          address: 'Rua Inventada',
          addressNumber: '10',
          complement: 'Sala 2',
          province: 'Centro',
          postalCode: '01001000',
          notificationDisabled: true,
          externalReference: BILL_CUSTOMER,
        },
      ]);
    });

    it("is one customer per Bill, beside the Church's untouched payment customer", async () => {
      const payments = new AsaasPaymentProvider({
        client: new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http }),
        webhookToken: DOCS_WEBHOOK_TOKEN,
      });
      const { customer: paying } = await payments.ensureCustomer({
        churchId: CHURCH,
        customer: null,
        payer: { name: PAYER.legalName, document: PAYER.document },
      });
      const before = server.requests.length;

      const first = await provider.issue(INVOICE);
      const second = await provider.issue({
        ...INVOICE,
        reference: 'church-nfse-b1959000-0000-4000-8000-000000000002',
        customer: {
          reference: OTHER_BILL_CUSTOMER,
          customerId: null,
          payer: OTHER_PAYER,
        },
      });

      expect(server.customersOf(BILL_CUSTOMER)).toEqual([first.customerId]);
      expect(server.customersOf(OTHER_BILL_CUSTOMER)).toEqual([
        second.customerId,
      ]);
      expect(new Set([paying, first.customerId, second.customerId]).size).toBe(
        3,
      );
      expect(
        server.requests
          .slice(before)
          .filter(({ path }) => path.includes(paying)),
      ).toEqual([]);
      // What the payment clean-up finds, and deletes, by the Church's id.
      expect(await payments.findChurchCustomers({ churchId: CHURCH })).toEqual([
        paying,
      ]);
    });

    it("is never another's customer, if Asaas ignores the reference filter", async () => {
      const payments = new AsaasPaymentProvider({
        client: new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http }),
        webhookToken: DOCS_WEBHOOK_TOKEN,
      });
      const { customer: paying } = await payments.ensureCustomer({
        churchId: CHURCH,
        customer: null,
        payer: { name: PAYER.legalName, document: PAYER.document },
      });
      server.ignoreTheCustomerReferenceFilter();
      const before = server.requests.length;

      const created = await provider.issue(INVOICE);
      const updated = await provider.issue(INVOICE);

      expect(server.customersOf(BILL_CUSTOMER)).toEqual([created.customerId]);
      expect(updated.customerId).toBe(created.customerId);
      expect(server.customersOf(CHURCH)).toEqual([paying]);
      const sent = server.requests.slice(before);
      expect(sent.filter(({ path }) => path.includes(paying))).toEqual([]);
      expect(
        requestsTo('PUT', /^\/customers\//).map(({ path }) => path),
      ).toEqual([`/customers/${created.customerId}`]);
    });

    it.each([
      ['told its id', true],
      ['by its reference', false],
    ])('is updated before a second try, %s', async (_, isTold) => {
      const { customerId } = await provider.issue(INVOICE);
      const corrected = {
        ...PAYER,
        address: { ...PAYER.address, cep: '20040002', complement: null },
      };

      const again = await provider.issue({
        ...INVOICE,
        customer: {
          reference: BILL_CUSTOMER,
          customerId: isTold ? customerId : null,
          payer: corrected,
        },
      });

      expect(again.customerId).toBe(customerId);
      expect(server.customersOf(BILL_CUSTOMER)).toEqual([customerId]);
      // The removed complement is cleared, not kept.
      expect(server.addressOf(customerId)).toEqual({
        address: 'Rua Inventada',
        addressNumber: '10',
        complement: '',
        province: 'Centro',
        postalCode: '20040002',
      });
      const updated = server.requests.findLastIndex(
        ({ method, path }) => method === 'PUT' && path.startsWith('/customers'),
      );
      const sent = server.requests.findLastIndex(
        ({ method, path }) => method === 'POST' && path === '/invoices',
      );
      expect(updated).toBeLessThan(sent);
    });

    it('is made again when Asaas no longer has the customer', async () => {
      const { customerId } = await provider.issue(INVOICE);
      await new AsaasClient({
        apiKey: DOCS_API_KEY,
        http: server.http,
      }).deleteCustomer({ id: customerId });

      const again = await provider.issue({
        ...INVOICE,
        customer: { ...INVOICE.customer, customerId },
      });

      expect(again.customerId).not.toBe(customerId);
    });

    it('is found after a create whose answer was lost, never made twice', async () => {
      server.timeOutTheNextCustomerCreate();
      await thrownBy(provider.issue(INVOICE));

      const { customerId } = await provider.issue(INVOICE);

      expect(server.customersOf(BILL_CUSTOMER)).toEqual([customerId]);
      expect(requestsTo('POST', /^\/customers$/)).toHaveLength(1);
    });
  });

  describe('its notices', () => {
    it('are all off before the invoice is sent', async () => {
      const { customerId } = await provider.issue(INVOICE);
      expect(requestsTo('PUT', /^\/notifications\//)).toHaveLength(
        NOTIFICATIONS.length,
      );
      const [sent] = invoicesSent();
      expect(sent?.noticesOnAtRequest[customerId]).toEqual([]);
    });

    it('fail the try when one stays on, issuing and refusing nothing', async () => {
      start({ noticeLeftOn: 'PAYMENT_CREATED', noticeStaysOn: true });
      const error = await thrownBy(provider.issue(INVOICE));
      expect(error).not.toBeInstanceOf(InvoiceProviderError);
      expect(invoicesSent()).toEqual([]);
    });
  });

  it.each([
    ['SCHEDULED', 'issuing'],
    ['SYNCHRONIZED', 'issuing'],
    ['AUTHORIZED', 'authorised'],
    ['ERROR', 'refused'],
    ['PROCESSING_CANCELLATION', 'cancelling'],
    ['CANCELED', 'cancelled'],
    ['CANCELLATION_DENIED', 'cancel-denied'],
    ['AN_INVENTED_STATUS', 'issuing'],
  ])('reads %s as %s', async (status, state) => {
    const issued = await provider.issue(INVOICE);
    server.invoices.move(issued.invoiceId, status);
    expect(await provider.read(issued)).toMatchObject({ state });
    expect(await byReference()).toEqual([{ ...issued, state }]);
  });

  describe('a refusal', () => {
    it.each([
      ['the invoice', 'POST', /^\/invoices$/],
      ['the new customer', 'POST', /^\/customers$/],
    ])('is Asaas rejecting the data of %s', async (_, method, path) => {
      server.failNext({ method, path, answer: invalidDataReply });
      expect(await refusalOf(provider.issue(INVOICE))).toBe('invalid-request');
      expect(await byReference()).toEqual([]);
    });

    it("is Asaas rejecting the customer's new data", async () => {
      await provider.issue(INVOICE);
      server.failNext({
        method: 'PUT',
        path: /^\/customers\//,
        answer: invalidDataReply,
      });
      expect(await refusalOf(provider.issue(INVOICE))).toBe('invalid-request');
      expect(invoicesSent()).toHaveLength(1);
    });

    it.each([
      ['a bad key', unauthorizedReply],
      ['a missing permission', forbiddenReply],
      ['a rate limit', rateLimitReply],
      ["Asaas's own failure", serverErrorReply],
      ['a timeout', 'timeout' as const],
    ])('is not %s, at any step, and nothing is asked twice', async (_, answer) => {
      const steps: [string, RegExp][] = [
        ['GET', /^\/customers$/],
        ['POST', /^\/customers$/],
        ['PUT', /^\/customers\//],
        ['GET', /\/notifications$/],
        ['PUT', /^\/notifications\//],
        ['POST', /^\/invoices$/],
      ];
      for (const [method, path] of steps) {
        start();
        // An update needs a customer that is already there.
        if (method === 'PUT' && path.source.includes('customers')) {
          await provider.issue(INVOICE);
        }
        const before = requestsTo(method, path).length;
        server.failNext({ method, path, answer });
        const error = await thrownBy(provider.issue(INVOICE));
        expect(error).not.toBeInstanceOf(InvoiceProviderError);
        expect(requestsTo(method, path)).toHaveLength(before + 1);
      }
    });

    it('is not a 400 to a request that carries none of its data', async () => {
      server.failNext({
        method: 'GET',
        path: /\/notifications$/,
        answer: invalidDataReply,
      });
      const error = await thrownBy(provider.issue(INVOICE));
      expect(error).not.toBeInstanceOf(InvoiceProviderError);
    });
  });

  it('finds by its reference an invoice whose answer was lost', async () => {
    server.invoices.timeOutTheNextCreate();
    const error = await thrownBy(provider.issue(INVOICE));
    expect(error).not.toBeInstanceOf(InvoiceProviderError);
    expect(await byReference()).toEqual([
      expect.objectContaining({ reference: REFERENCE, state: 'issuing' }),
    ]);
  });

  describe('time', () => {
    /** Asaas answers each request only after `seconds`. */
    const slowProvider = (seconds: number) =>
      new AsaasInvoiceProvider({
        client: new AsaasClient({
          apiKey: DOCS_API_KEY,
          http: async (request) => {
            const milliseconds = seconds * 1000;
            setTestClock({
              instant: addMilliseconds({ instant: now(), milliseconds }),
            });
            return await server.http(request);
          },
        }),
      });

    it('sends the invoice within 2 minutes of the start', async () => {
      // 12 requests come before the invoice: 108 seconds.
      await slowProvider(9).issue(INVOICE);
      expect(invoicesSent()).toHaveLength(1);
    });

    it('sends none later than that, and refuses nothing', async () => {
      // 12 requests come before the invoice: 120 seconds.
      const error = await thrownBy(slowProvider(10).issue(INVOICE));
      expect(error).not.toBeInstanceOf(InvoiceProviderError);
      expect(invoicesSent()).toEqual([]);
    });
  });

  // A request's signal stops hearing its timeout once the Request is collected.
  const unanswered: Request[] = [];

  it('gives up on a request Asaas never answers, refusing nothing', async () => {
    const hanging = new AsaasInvoiceProvider({
      client: new AsaasClient({
        apiKey: DOCS_API_KEY,
        timeoutMs: 5,
        http: async (request) => {
          unanswered.push(request);
          const { signal } = request;
          return await new Promise((_, reject) => {
            if (signal.aborted) reject(signal.reason);
            signal.addEventListener('abort', () => reject(signal.reason));
          });
        },
      }),
    });
    expect(await thrownBy(hanging.issue(INVOICE))).toMatchObject({
      name: 'TimeoutError',
    });
  });

  describe('the list', () => {
    const DAY = parseCalendarDay({ value: '2027-03-01' });
    const idsOf = (count: number, day: string) =>
      Array.from({ length: count }, () =>
        server.invoices.add({
          effectiveDate: day,
          externalReference: REFERENCE,
        }),
      );

    it('reads every page, oldest first', async () => {
      const newer = idsOf(130, '2027-03-02');
      const older = idsOf(120, '2027-03-01');
      const before = server.requests.length;

      const byDay = await provider.list({ by: 'day', issuedSince: DAY });
      const named = await byReference();

      const expected = [...older, ...newer];
      expect(byDay.map(({ invoiceId }) => invoiceId)).toEqual(expected);
      expect(named.map(({ invoiceId }) => invoiceId)).toEqual(expected);
      expect(server.requests.slice(before).map(({ query }) => query)).toEqual([
        { 'effectiveDate[Ge]': '2027-03-01', offset: '0', limit: '100' },
        { 'effectiveDate[Ge]': '2027-03-01', offset: '100', limit: '100' },
        { 'effectiveDate[Ge]': '2027-03-01', offset: '200', limit: '100' },
        { externalReference: REFERENCE, offset: '0', limit: '100' },
        { externalReference: REFERENCE, offset: '100', limit: '100' },
        { externalReference: REFERENCE, offset: '200', limit: '100' },
      ]);
    });

    it.each([
      ['ours alone, beside an older live one', true],
      ['nothing, when there is only another', false],
    ])('by reference, if Asaas ignores the filter, is %s', async (_, hasOurs) => {
      server.invoices.ignoreTheReferenceFilter();
      server.invoices.add({
        status: 'AUTHORIZED',
        effectiveDate: '2027-03-01',
        externalReference: 'church-nfse-b1959000-0000-4000-8000-000000000002',
      });
      const ours = hasOurs ? [await provider.issue(INVOICE)] : [];

      expect(await byReference()).toEqual(ours);
    });

    const MALFORMED: [string, Parameters<typeof server.invoices.add>[0]][] = [
      ['no customer', { customer: undefined }],
      ['no value', { value: undefined }],
      ['a day that is none', { effectiveDate: 'soon' }],
    ];

    it("by day, leaves out the company's other invoices, whatever is wrong with them", async () => {
      for (const externalReference of [null, 'other-work-1']) {
        server.invoices.add({ externalReference });
        for (const [, fields] of MALFORMED) {
          server.invoices.add({ externalReference, ...fields });
        }
      }
      const ours = await provider.issue(INVOICE);
      expect(await provider.list({ by: 'day', issuedSince: DAY })).toEqual([
        ours,
      ]);
    });

    it.each(
      MALFORMED,
    )('by day, fails on one of ours with %s', async (_, fields) => {
      server.invoices.add({ externalReference: REFERENCE, ...fields });
      await thrownBy(provider.list({ by: 'day', issuedSince: DAY }));
    });

    it('by reference, fails on any it cannot read: that one could be ours', async () => {
      server.invoices.ignoreTheReferenceFilter();
      server.invoices.add({ customer: undefined });
      await thrownBy(byReference());
    });
  });

  describe('a cancellation', () => {
    const authorised = async () => {
      const issued = await provider.issue(INVOICE);
      server.invoices.move(issued.invoiceId, 'AUTHORIZED');
      return issued;
    };

    it('is asked of the city too, never only of Asaas', async () => {
      await provider.cancel(await authorised());
      expect(requestsTo('POST', /\/cancel$/).map(({ body }) => body)).toEqual([
        {},
      ]);
    });

    it('is never asked for one not authorised', async () => {
      const issued = await provider.issue(INVOICE);
      expect(await refusalOf(provider.cancel(issued))).toBe('wrong-state');
      expect(requestsTo('POST', /\/cancel$/)).toEqual([]);
    });

    it('Asaas answers with 400 is denied while the invoice is still authorised', async () => {
      const issued = await authorised();
      server.failNext({
        method: 'POST',
        path: /\/cancel$/,
        answer: invalidDataReply,
      });
      expect(await provider.cancel(issued)).toEqual({
        ...issued,
        state: 'cancel-denied',
      });
    });

    it.each([
      ['PROCESSING_CANCELLATION', 'cancelling'],
      ['CANCELED', 'cancelled'],
      ['CANCELLATION_DENIED', 'cancel-denied'],
    ])('Asaas answers with 400 as it becomes %s is %s', async (status, state) => {
      const issued = await authorised();
      // It moves between our read and our request, so Asaas answers 400.
      const moving = new AsaasInvoiceProvider({
        client: new AsaasClient({
          apiKey: DOCS_API_KEY,
          http: async (request) => {
            if (request.url.endsWith('/cancel')) {
              server.invoices.move(issued.invoiceId, status);
            }
            return await server.http(request);
          },
        }),
      });
      expect(await moving.cancel(issued)).toEqual({ ...issued, state });
    });

    it.each([
      ['a bad key', unauthorizedReply],
      ['a missing permission', forbiddenReply],
      ['a rate limit', rateLimitReply],
      ["Asaas's own failure", serverErrorReply],
      ['a timeout', 'timeout' as const],
    ])('fails on %s, refusing nothing', async (_, answer) => {
      const issued = await authorised();
      server.failNext({ method: 'POST', path: /\/cancel$/, answer });
      const error = await thrownBy(provider.cancel(issued));
      expect(error).not.toBeInstanceOf(InvoiceProviderError);
    });
  });

  it("puts no payer data, refusal text or PDF link in an error or an answer but the read's", async () => {
    const TEXT = 'Igreja Inventada, 11222333000181, Rua Inventada: recusado';
    const refused = {
      ...invalidDataReply,
      body: { errors: [{ code: 'error_code', description: TEXT }] },
    };
    const said: unknown[] = [];
    for (const path of [/^\/customers$/, /^\/invoices$/]) {
      start();
      server.failNext({ method: 'POST', path, answer: refused });
      said.push(await thrownBy(provider.issue(INVOICE)));
    }
    const issued = await provider.issue(INVOICE);
    server.invoices.move(issued.invoiceId, 'ERROR', TEXT);
    said.push(await provider.read(issued));
    server.invoices.move(issued.invoiceId, 'AUTHORIZED', TEXT);
    said.push(await byReference());
    server.failNext({ method: 'POST', path: /\/cancel$/, answer: refused });
    said.push(await provider.cancel(issued));
    said.push(await provider.cancel(issued));

    const told = said
      .map((value) =>
        value instanceof Error
          ? `${value.stack} ${JSON.stringify(value)} ${String(value.cause)}`
          : JSON.stringify(value),
      )
      .join('\n');
    expect(told).not.toMatch(/Inventada|11222333000181|recusado|\.pdf/);
  });
});
