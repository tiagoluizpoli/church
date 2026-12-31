import type { CalendarDay } from '@lunalabs/time';
import type { PaymentProviderName } from './payment-provider';
import type { ServiceInvoiceTry } from '@/modules/billing/domain/services/invoice/service-invoice-standing.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/** A Bill's Service Invoice: its live try, else its newest. */
export interface BillServiceInvoice extends ServiceInvoiceTry {
  /** The one it was made for: no other provider can be asked about it. */
  provider: PaymentProviderName;
  /** The provider's id for it; null before it was sent. */
  providerInvoiceId: string | null;
}

/** What Faturamento needs to know of one Bill's Service Invoice. */
export interface BillInvoiceFacts {
  billId: string;
  /** Its status is `paid` now. */
  isBillPaid: boolean;
  /** Null when the Bill never had one. */
  invoice: BillServiceInvoice | null;
  /** The Bill qualifies for one from `opensOn`; false with no such day. */
  qualifies: boolean;
}

export interface ListBillInvoiceFactsInput {
  churchId: ChurchId;
  billIds: string[];
  /** The start date while invoices are on; null while they are off. */
  opensOn: CalendarDay | null;
}

export interface HasServiceInvoiceInput {
  churchId: ChurchId;
}

/** The Church's own reads of its Service Invoices; it writes nothing. */
export interface BillInvoiceRepository {
  /** One entry per Bill of this Church among `billIds`, by id; any other is left out. */
  listFacts(input: ListBillInvoiceFactsInput): Promise<BillInvoiceFacts[]>;
  /** Whether any Bill of the Church has a Service Invoice, in any state. */
  hasAny(input: HasServiceInvoiceInput): Promise<boolean>;
}
