import type { Served } from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import {
  invalidDataReply,
  notFoundReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/errors.reply';
import { invoiceReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/invoice.reply';

/** Statuses whose invoice the city holds as valid, so it has a PDF. */
const VALID = ['AUTHORIZED', 'PROCESSING_CANCELLATION', 'CANCELLATION_DENIED'];

interface StoredInvoice {
  id: string;
  status: string;
  customer: string;
  value: number;
  effectiveDate: string;
  externalReference: string | null;
  statusDescription: string | null;
}

interface AsaasDocsInvoicesInput {
  nextId: () => string;
  hasCustomer: (id: string) => boolean;
  page: (url: URL, items: unknown[]) => Served;
}

interface ServeInvoiceInput {
  method: string;
  id: string | undefined;
  sub: string | undefined;
  url: URL;
  body: Record<string, unknown> | undefined;
}

/**
 * The simulated Asaas's Service Invoices, behaving as its documentation says:
 * nothing here was seen on the sandbox yet (#1960). Lists come newest first,
 * since the documentation promises no order.
 */
export class AsaasDocsInvoices {
  private readonly stored = new Map<string, StoredInvoice>();
  private readonly input: AsaasDocsInvoicesInput;
  private timeOutNextCreate = false;
  private ignoresReference = false;

  constructor(input: AsaasDocsInvoicesInput) {
    this.input = input;
  }

  /** The next create is stored by Asaas, but the client times out. */
  timeOutTheNextCreate(): void {
    this.timeOutNextCreate = true;
  }

  /** Every list is answered as if it had no reference filter. */
  ignoreTheReferenceFilter(): void {
    this.ignoresReference = true;
  }

  /** The city, or a person in Asaas's panel, moves an invoice. */
  move(id: string, status: string, statusDescription?: string): void {
    const invoice = this.stored.get(id);
    if (!invoice) throw new Error(`The simulated Asaas has no invoice ${id}`);
    invoice.status = status;
    invoice.statusDescription = statusDescription ?? null;
  }

  /** One made without the adapter, such as the company's other work. */
  add(fields: Partial<StoredInvoice>): string {
    const id = this.input.nextId();
    this.stored.set(id, {
      status: 'SCHEDULED',
      customer: 'cus_000000009999',
      value: 300,
      effectiveDate: '2027-03-15',
      externalReference: null,
      statusDescription: null,
      ...fields,
      id,
    });
    return id;
  }

  serve({ method, id, sub, url, body }: ServeInvoiceInput): Served | 'timeout' {
    if (method === 'POST' && !id) return this.create(body ?? {});
    if (method === 'GET' && !id) return this.list(url);
    const invoice = id ? this.stored.get(id) : undefined;
    if (!invoice) return { reply: notFoundReply };
    if (method === 'GET' && !sub) return this.answer(invoice);
    if (method === 'POST' && sub === 'cancel') {
      if (invoice.status !== 'AUTHORIZED') return { reply: invalidDataReply };
      invoice.status = 'PROCESSING_CANCELLATION';
      return this.answer(invoice);
    }
    throw new Error(`The simulated Asaas has no ${method} ${url.pathname}`);
  }

  private create(body: Record<string, unknown>): Served | 'timeout' {
    const { customer, value, effectiveDate, externalReference } = body;
    const isTaken =
      typeof customer === 'string' &&
      this.input.hasCustomer(customer) &&
      typeof value === 'number' &&
      value > 0 &&
      typeof effectiveDate === 'string' &&
      typeof externalReference === 'string';
    if (!isTaken) return { reply: invalidDataReply };
    const id = this.add({ customer, value, effectiveDate, externalReference });
    if (this.timeOutNextCreate) {
      this.timeOutNextCreate = false;
      return 'timeout';
    }
    const invoice = this.stored.get(id);
    return invoice ? this.answer(invoice) : { reply: notFoundReply };
  }

  private list(url: URL): Served {
    const reference = this.ignoresReference
      ? null
      : url.searchParams.get('externalReference');
    const since = url.searchParams.get('effectiveDate[Ge]');
    const matches = [...this.stored.values()]
      .filter(
        (invoice) =>
          reference === null || invoice.externalReference === reference,
      )
      .filter((invoice) => since === null || invoice.effectiveDate >= since)
      .reverse();
    return this.input.page(
      url,
      matches.map((invoice) => this.bodyOf(invoice)),
    );
  }

  private answer(invoice: StoredInvoice): Served {
    return { reply: invoiceReply, body: this.bodyOf(invoice) };
  }

  private bodyOf(invoice: StoredInvoice) {
    return {
      ...invoiceReply.body,
      ...invoice,
      pdfUrl: VALID.includes(invoice.status)
        ? `https://sandbox.asaas.com/nfse/${invoice.id}.pdf`
        : null,
    };
  }
}
