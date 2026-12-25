import {
  addMinutes,
  compareCalendarDays,
  compareInstants,
  now,
} from '@lunalabs/time';
import type {
  AsaasApi,
  AsaasInvoiceBody,
  AsaasInvoiceCustomerBody,
  AsaasInvoiceTaxes,
} from './asaas-client.types';
import { findAsaasCustomers, switchOffAsaasNotices } from './asaas-customer';
import type {
  AsaasInvoiceInput,
  AsaasInvoiceNoticesInput,
  AsaasInvoicePayerInput,
  AsaasInvoiceProviderInput,
  AsaasInvoiceTaxesInput,
  AsaasRefusableInput,
  AsaasSaveCustomerInput,
  AsaasSortedInvoicesInput,
} from './asaas-invoice-provider.types';
import { AsaasRequestError } from './asaas-request-error';
import { ASAAS_LARGEST_PAGE, asaasDayOf } from './asaas-values';
import type {
  InvoiceCustomer,
  InvoiceProvider,
  IssueInvoiceInput,
  ListInvoicesInput,
  ProviderInvoice,
  ProviderInvoiceInput,
  ProviderInvoiceState,
  ReadProviderInvoice,
} from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { InvoiceProviderError } from '@/modules/billing/domain/errors/invoice-provider-error';
import { INVOICE_REFERENCE_PREFIX } from '@/modules/billing/domain/services/invoice/invoice-reference';

/**
 * How each Asaas invoice status reads
 * (https://docs.asaas.com/docs/emitindo-notas-fiscais-de-servico). One that
 * isn't here reads as being issued.
 */
const STATES: Record<string, ProviderInvoiceState> = {
  SCHEDULED: 'issuing',
  SYNCHRONIZED: 'issuing',
  AUTHORIZED: 'authorised',
  ERROR: 'refused',
  PROCESSING_CANCELLATION: 'cancelling',
  CANCELED: 'cancelled',
  CANCELLATION_DENIED: 'cancel-denied',
};

/** Valid for the city, so its PDF may be shown. */
const VALID_STATES: ProviderInvoiceState[] = [
  'authorised',
  'cancelling',
  'cancel-denied',
];

/**
 * How long one invoice request may take. A lost answer costs a wait of 10
 * minutes; a try that outlives that wait would cost a second invoice.
 */
export const ASAAS_INVOICE_TIMEOUT_MS = 10_000;

/**
 * How long after `issue` began it may still send the invoice. With the
 * sender's own 2 minutes and the last request's time limit, a slow try ends
 * well before the next one may begin, 10 minutes after it.
 */
const SEND_WINDOW_MINUTES = 2;

const BAD_REQUEST = 400;
const NOT_FOUND = 404;

/**
 * The invoice seam over Asaas (spec #1553, section 1), through our own REST
 * client. Written from Asaas's pages and unproven on the sandbox until #1960.
 *
 * Only a 400 to the payer's or the invoice's data is a refusal, by the HTTP
 * code alone. Anything else (the key, a permission, a rate limit, a timeout)
 * is thrown as it came, never waited out or asked again here.
 */
export class AsaasInvoiceProvider implements InvoiceProvider {
  readonly provider = 'asaas' as const;
  private readonly client: AsaasApi;

  constructor({ client }: AsaasInvoiceProviderInput) {
    this.client = client;
  }

  async issue({
    reference,
    customer,
    amountCentavos,
    issueOn,
    description,
    observations,
    taxValues,
  }: IssueInvoiceInput): Promise<ProviderInvoice> {
    if (amountCentavos <= 0) {
      throw new InvoiceProviderError({
        refusal: 'invalid-request',
        message: `Invoice ${reference} has no amount.`,
      });
    }
    const sendBefore = addMinutes({
      instant: now(),
      minutes: SEND_WINDOW_MINUTES,
    });
    const refused = new InvoiceProviderError({
      refusal: 'invalid-request',
      message: `Asaas refused the data of invoice ${reference}.`,
    });
    const customerId = await this.saveCustomer({ customer, refused });
    await this.switchOffNotices({ customer: customerId });
    const body: AsaasInvoiceBody = {
      customer: customerId,
      externalReference: reference,
      serviceDescription: description,
      observations,
      value: amountCentavos / 100,
      deductions: 0,
      effectiveDate: issueOn,
      municipalServiceCode: taxValues.serviceCode,
      municipalServiceName: taxValues.serviceName,
      taxes: taxesOf({ taxValues }),
    };
    if (compareInstants({ left: now(), right: sendBefore }) >= 0) {
      throw new Error(`Asaas was too slow to send invoice ${reference}.`);
    }
    const invoice = await refusable({
      ask: () => this.client.createInvoice({ body }),
      refusals: { [BAD_REQUEST]: refused },
    });
    return invoiceOf({ invoice });
  }

  async read({
    invoiceId,
  }: ProviderInvoiceInput): Promise<ReadProviderInvoice | null> {
    const found = await this.client.getInvoice({ id: invoiceId });
    if (!found) return null;
    const invoice = invoiceOf({ invoice: found });
    const isValid = VALID_STATES.includes(invoice.state);
    return { ...invoice, pdfUrl: (isValid && found.pdfUrl) || null };
  }

  async list(input: ListInvoicesInput): Promise<ProviderInvoice[]> {
    const filter =
      input.by === 'reference'
        ? { externalReference: input.reference }
        : {
            effectiveSince: input.issuedSince,
            // The company's other invoices may lack what we require of ours.
            referencePrefix: INVOICE_REFERENCE_PREFIX,
          };
    const found: ProviderInvoice[] = [];
    for (let offset = 0; ; offset += ASAAS_LARGEST_PAGE) {
      const page = await this.client.listInvoices({
        ...filter,
        offset,
        limit: ASAAS_LARGEST_PAGE,
      });
      found.push(...page.data.map((invoice) => invoiceOf({ invoice })));
      if (!page.hasMore) break;
    }
    // The sender adopts what a reference finds: never trust Asaas's filter alone.
    const asked = found.filter(
      ({ reference }) => input.by === 'day' || reference === input.reference,
    );
    return oldestFirst({ invoices: asked });
  }

  async cancel({ invoiceId }: ProviderInvoiceInput): Promise<ProviderInvoice> {
    const found = await this.read({ invoiceId });
    const unknown = new InvoiceProviderError({
      refusal: 'unknown-invoice',
      message: `Asaas has no invoice ${invoiceId}.`,
    });
    if (!found) throw unknown;
    if (found.state !== 'authorised') {
      throw new InvoiceProviderError({
        refusal: 'wrong-state',
        message: `Invoice ${invoiceId} is ${found.state}: no cancel.`,
      });
    }
    try {
      const invoice = await refusable({
        ask: () => this.client.cancelInvoice({ id: invoiceId }),
        refusals: { [NOT_FOUND]: unknown },
      });
      return invoiceOf({ invoice });
    } catch (error) {
      const isBadRequest =
        error instanceof AsaasRequestError && error.status === BAD_REQUEST;
      if (!isBadRequest) throw error;
    }
    // Asaas won't cancel it, or it changed meanwhile: only a new read can say.
    const reread = await this.read({ invoiceId });
    if (!reread) throw unknown;
    const { pdfUrl, ...invoice } = reread;
    const isDenied = invoice.state === 'authorised';
    return isDenied ? { ...invoice, state: 'cancel-denied' } : invoice;
  }

  /** The Bill's one customer, made or updated to this payer; answers its id. */
  private async saveCustomer({
    customer: { reference, customerId, payer },
    refused,
  }: AsaasSaveCustomerInput): Promise<string> {
    const refusals = { [BAD_REQUEST]: refused };
    const id = await this.findCustomer({ reference, customerId });
    const body = customerBodyOf({ reference, payer });
    if (id === undefined) {
      const created = await refusable({
        ask: () => this.client.createCustomer({ body }),
        refusals,
      });
      return created.id;
    }
    const { complement = '' } = body;
    await refusable({
      ask: () =>
        this.client.updateCustomer({ id, body: { ...body, complement } }),
      refusals,
    });
    return id;
  }

  /** By the id we hold, else by our reference: Asaas may have lost or removed it. */
  private async findCustomer({
    reference,
    customerId,
  }: Pick<InvoiceCustomer, 'reference' | 'customerId'>): Promise<
    string | undefined
  > {
    if (customerId !== null) {
      const known = await this.client.getCustomer({ id: customerId });
      if (known && known.deleted !== true) return known.id;
    }
    const [found] = await findAsaasCustomers({
      client: this.client,
      externalReference: reference,
    });
    return found;
  }

  /** Nothing is issued while Asaas could still write to the payer. */
  private async switchOffNotices({
    customer,
  }: AsaasInvoiceNoticesInput): Promise<void> {
    const stillOn = await switchOffAsaasNotices({
      client: this.client,
      customer,
    });
    if (stillOn.length === 0) return;
    throw new Error(
      `Customer ${customer} still has ${stillOn.length} notice(s) on.`,
    );
  }
}

/** Asks Asaas; an HTTP code named in `refusals` throws that, any other error itself. */
async function refusable<Reply>({
  ask,
  refusals,
}: AsaasRefusableInput<Reply>): Promise<Reply> {
  try {
    return await ask();
  } catch (error) {
    if (!(error instanceof AsaasRequestError)) throw error;
    throw refusals[error.status] ?? error;
  }
}

/** Asaas documents no order: by day, then by id, so it is always the same. */
function oldestFirst({
  invoices,
}: AsaasSortedInvoicesInput): ProviderInvoice[] {
  return invoices.toSorted(
    (a, b) =>
      compareCalendarDays({ left: a.issuedOn, right: b.issuedOn }) ||
      (a.invoiceId < b.invoiceId ? -1 : 1),
  );
}

function customerBodyOf({
  reference,
  payer,
}: AsaasInvoicePayerInput): AsaasInvoiceCustomerBody {
  const { legalName, document, address } = payer;
  const { street, number, complement, cep } = address;
  return {
    name: legalName,
    cpfCnpj: document,
    address: street,
    addressNumber: number,
    ...(complement && { complement }),
    province: address.bairro,
    postalCode: cep,
    notificationDisabled: true,
    externalReference: reference,
  };
}

function taxesOf({ taxValues }: AsaasInvoiceTaxesInput): AsaasInvoiceTaxes {
  const { retainIss, issRate, otherRates, optionalCodes } = taxValues;
  const { pis, cofins, csll, inss, ir } = otherRates;
  return {
    retainIss,
    iss: issRate,
    ...(pis !== null && { pis }),
    ...(cofins !== null && { cofins }),
    ...(csll !== null && { csll }),
    ...(inss !== null && { inss }),
    ...(ir !== null && { ir }),
    ...optionalCodes,
  };
}

function invoiceOf({ invoice }: AsaasInvoiceInput): ProviderInvoice {
  const { id, customer, externalReference, value, effectiveDate, status } =
    invoice;
  return {
    invoiceId: id,
    customerId: customer,
    // The company's other invoices may have none.
    reference: externalReference ?? '',
    amountCentavos: Math.round(value * 100),
    issuedOn: asaasDayOf({ value: effectiveDate }),
    state: STATES[status] ?? 'issuing',
  };
}
