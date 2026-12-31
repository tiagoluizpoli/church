import type { IInvoiceSettingsReader } from './invoice-settings-reader';
import type { BillInvoiceRepository } from '@/modules/billing/domain/contracts/infrastructure/bill-invoice.repository';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { ServiceInvoiceStanding } from '@/modules/billing/domain/services/invoice/service-invoice-standing.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/** A Bill's Service Invoice as Faturamento shows it. */
export interface BillInvoiceView {
  state: ServiceInvoiceStanding;
  /** Baixar is offered: it is ready, and its provider can be asked for the PDF. */
  canDownload: boolean;
}

export interface ReadBillInvoicesInput {
  churchId: ChurchId;
  /** The Church's Bills on the page. */
  billIds: string[];
}

export interface BillInvoices {
  /** Invoices are on, or some Bill of the Church has one, on the page or not. */
  showsServiceInvoices: boolean;
  /** By Bill id; a Bill with no invoice and none coming is left out. */
  byBillId: Map<string, BillInvoiceView>;
}

export interface OpenBillInvoiceInput {
  churchId: ChurchId;
  billId: string;
}

export type BillInvoiceDownload =
  | {
      kind: 'ready';
      /** The provider's PDF, read now. Never stored and never logged. */
      pdfUrl: string;
    }
  /** The Bill has no valid invoice, or its provider can't be asked. */
  | { kind: 'not-available' }
  /** No such Bill in this Church. */
  | { kind: 'not-found' };

/** What the Church sees of its Service Invoices; it writes nothing. */
export interface IBillInvoiceReader {
  /** Calls no provider: the state is the last one saved. */
  read(input: ReadBillInvoicesInput): Promise<BillInvoices>;
  /** Asks the provider for a fresh link. */
  openDownload(input: OpenBillInvoiceInput): Promise<BillInvoiceDownload>;
}

export interface BillInvoiceReaderDependencies {
  billInvoiceRepository: BillInvoiceRepository;
  invoiceSettings: IInvoiceSettingsReader;
  /** Null with `BILLING_PROVIDER=off`: nobody can be asked for a link. */
  invoiceProvider: Pick<InvoiceProvider, 'provider' | 'read'> | null;
}
