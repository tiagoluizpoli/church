import { addCalendarDays, type CalendarDay } from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  InvoiceProvider,
  IssueInvoiceInput,
  ProviderInvoice,
  ProviderInvoiceInput,
} from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { InvoiceProviderError } from '@/modules/billing/domain/errors/invoice-provider-error';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';

/**
 * What a contract run needs beyond the port: how to make the city hall
 * answer. The fake implements it with its controls, the Asaas adapter (#1959)
 * with copied doc replies.
 */
export interface InvoiceProviderContractSubject {
  /** A provider with no invoices. */
  setUp(): Promise<InvoiceProvider>;
  /** Today in the provider's calendar. */
  today(): CalendarDay;
  /** The city authorises the invoice being issued. */
  authorise(input: ProviderInvoiceInput): Promise<void>;
  /** The city refuses the invoice being issued. */
  refuse(input: ProviderInvoiceInput): Promise<void>;
  /** The city carries out the cancellation asked for. */
  finishCancellation(input: ProviderInvoiceInput): Promise<void>;
  /** The city denies the cancellation asked for. */
  denyCancellation(input: ProviderInvoiceInput): Promise<void>;
}

export interface InvoiceContractRun {
  name: string;
  subject: InvoiceProviderContractSubject;
}

const REFERENCE = 'church-nfse-b1954000-0000-4000-8000-000000000001';
const OTHER_REFERENCE = 'church-nfse-b1954000-0000-4000-8000-000000000002';
const UNKNOWN = 'b1954000-0000-4000-8000-0000000000ff';

/** Made up: no real person, document or address. */
const CUSTOMER: IssueInvoiceInput['customer'] = {
  reference: 'church-nfse-payer-b1954000-0000-4000-8000-0000000000a1',
  customerId: null,
  payer: {
    legalName: 'Igreja Inventada',
    documentType: 'cnpj',
    document: '11222333000181',
    address: {
      street: 'Rua Inventada',
      number: '10',
      complement: null,
      bairro: 'Centro',
      city: 'São Paulo',
      uf: 'SP',
      cep: '01001000',
    },
  },
};

/** The invoice seam's contract (spec #1553, section 1): every adapter passes these cases. */
export function describeInvoiceProviderContract({
  name,
  subject,
}: InvoiceContractRun): void {
  describe(`invoice provider contract: ${name}`, () => {
    let provider: InvoiceProvider;

    beforeEach(async () => {
      provider = await subject.setUp();
    });

    const issue = (
      over: Partial<IssueInvoiceInput> = {},
    ): Promise<ProviderInvoice> =>
      provider.issue({
        reference: REFERENCE,
        customer: CUSTOMER,
        amountCentavos: 9900,
        issueOn: subject.today(),
        description:
          'Licença de uso do software — março/2027: Escala de Voluntários',
        observations: 'Fatura de março/2027',
        taxValues: MADE_UP_TAX_VALUES,
        ...over,
      });

    const byReference = (reference: string) =>
      provider.list({ by: 'reference', reference });

    const refusalOf = async (call: Promise<unknown>) => {
      const error = await call.then(
        () => null,
        (thrown: unknown) => thrown,
      );
      expect(error).toBeInstanceOf(InvoiceProviderError);
      return (error as InvoiceProviderError).refusal;
    };

    /** The invoice in each state a provider answers, from a new one. */
    const reach: Record<
      ProviderInvoice['state'],
      () => Promise<ProviderInvoice>
    > = {
      issuing: async () => await issue(),
      authorised: async () => {
        const issued = await issue();
        await subject.authorise(issued);
        return issued;
      },
      refused: async () => {
        const issued = await issue();
        await subject.refuse(issued);
        return issued;
      },
      cancelling: async () => {
        const issued = await reach.authorised();
        await provider.cancel(issued);
        return issued;
      },
      cancelled: async () => {
        const issued = await reach.cancelling();
        await subject.finishCancellation(issued);
        return issued;
      },
      'cancel-denied': async () => {
        const issued = await reach.cancelling();
        await subject.denyCancellation(issued);
        return issued;
      },
    };

    it('issues an invoice, which is then being issued', async () => {
      const issued = await issue();
      expect(issued).toEqual({
        invoiceId: expect.any(String),
        customerId: expect.any(String),
        reference: REFERENCE,
        amountCentavos: 9900,
        issuedOn: subject.today(),
        state: 'issuing',
      });
    });

    it.each(
      Object.keys(reach) as ProviderInvoice['state'][],
    )('reads and lists an invoice that is %s', async (state) => {
      const issued = await reach[state]();
      const { pdfUrl, ...read } =
        (await provider.read(issued)) ?? expect.fail('not found');
      expect(read).toEqual({ ...issued, state });
      expect(await byReference(REFERENCE)).toEqual([{ ...issued, state }]);
      // A valid invoice has its PDF, also while a cancellation is asked or denied.
      const isValid = ['authorised', 'cancelling', 'cancel-denied'].includes(
        state,
      );
      expect(pdfUrl).toEqual(
        isValid ? expect.stringMatching(/^https:\/\//) : null,
      );
    });

    it('answers null for an invoice it does not know', async () => {
      expect(await provider.read({ invoiceId: UNKNOWN })).toBeNull();
    });

    it('issues twice for one reference, found by listing it', async () => {
      const first = await issue();
      const second = await issue();
      expect(second.invoiceId).not.toBe(first.invoiceId);
      const listed = await byReference(REFERENCE);
      expect(listed.map(({ invoiceId }) => invoiceId).sort()).toEqual(
        [first.invoiceId, second.invoiceId].sort(),
      );
    });

    it('lists by reference only what carries it', async () => {
      await issue();
      const other = await issue({ reference: OTHER_REFERENCE });
      expect(await byReference(OTHER_REFERENCE)).toEqual([other]);
      expect(await byReference('church-nfse-none')).toEqual([]);
    });

    it('lists what was issued since a day, that day included', async () => {
      const issued = await issue();
      const today = subject.today();
      const tomorrow = addCalendarDays({ day: today, days: 1 });
      expect(await provider.list({ by: 'day', issuedSince: today })).toEqual([
        issued,
      ]);
      expect(await provider.list({ by: 'day', issuedSince: tomorrow })).toEqual(
        [],
      );
    });

    it('keeps one customer for every try of a Bill, told its id or not', async () => {
      const { customerId } = await issue();
      const found = await issue();
      const told = await issue({ customer: { ...CUSTOMER, customerId } });
      expect([found.customerId, told.customerId]).toEqual([
        customerId,
        customerId,
      ]);
    });

    it('answers "cancelling" to a cancellation', async () => {
      const issued = await reach.authorised();
      expect(await provider.cancel(issued)).toEqual({
        ...issued,
        state: 'cancelling',
      });
    });

    it.each([
      'issuing',
      'refused',
      'cancelled',
    ] as const)('refuses to cancel one that is %s, leaving it as it was', async (state) => {
      const issued = await reach[state]();
      expect(await refusalOf(provider.cancel(issued))).toBe('wrong-state');
      expect(await provider.read(issued)).toMatchObject({ state });
    });

    it('refuses to cancel an invoice it does not know', async () => {
      const call = provider.cancel({ invoiceId: UNKNOWN });
      expect(await refusalOf(call)).toBe('unknown-invoice');
    });

    it('refuses an invoice of R$ 0, issuing nothing', async () => {
      expect(await refusalOf(issue({ amountCentavos: 0 }))).toBe(
        'invalid-request',
      );
      expect(await byReference(REFERENCE)).toEqual([]);
    });
  });
}
