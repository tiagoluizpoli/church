import type { CalendarDay, Instant } from '@lunalabs/time';
import type { InvoicePayer } from './invoice-provider';
import type { PaymentProviderName } from './payment-provider';
import type { StoredBillStatus } from '@/modules/billing/domain/services/bill/bill-standing.types';
import type { InvoiceRowState } from '@/modules/billing/domain/services/invoice/invoice-answer.types';
import type { InvoiceOrigin } from '@/modules/billing/domain/services/invoice/invoice-decision.types';
import type { AskedBill } from '@/modules/billing/domain/services/invoice/operator-invoice-refusal.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** One try at a Bill's Service Invoice. */
export interface StoredServiceInvoice extends InvoiceRowState {
  id: string;
  billId: string;
  provider: PaymentProviderName;
  origin: InvoiceOrigin;
  createdAt: Instant;
  triedAt: Instant | null;
}

/** What an invoice says of its Bill, read from the Bill alone: its Church may be gone. */
export interface InvoiceBill {
  billId: string;
  churchId: ChurchId | null;
  month: CalendarDay;
  status: StoredBillStatus;
  totalCentavos: number;
  paidOn: CalendarDay | null;
  /** The snapshot; null when the Bill never got a payer. */
  payer: InvoicePayer | null;
  /** Each line's Module prefix, in one fixed order. */
  modules: string[];
}

export interface ListBillsToInvoiceInput {
  opensOn: CalendarDay;
}

export interface AddJobInvoiceInput {
  billId: string;
  opensOn: CalendarDay;
  provider: PaymentProviderName;
  createdAt: Instant;
  tx: TransactionContext;
}

export interface AddOperatorInvoiceInput {
  billId: string;
  provider: PaymentProviderName;
  createdAt: Instant;
  tx: TransactionContext;
}

export interface RequestCancellationInput {
  id: string;
  at: Instant;
  tx: TransactionContext;
}

/** The Bill as the operator's commands show it: no payer, only whether it has one. */
export interface OperatorInvoiceBill extends AskedBill {
  billId: string;
  month: CalendarDay;
  /** Null once the Church is deleted. */
  church: OperatorInvoiceChurch | null;
}

export interface OperatorInvoiceChurch {
  id: string;
  name: string;
  slug: string;
}

export interface InvoicesOfProviderInput {
  provider: PaymentProviderName;
}

export interface InvoiceBillInput {
  billId: string;
  tx: TransactionContext;
}

export interface ClaimInvoiceInput {
  id: string;
  at: Instant;
  /** Tried later than this, it is another try's. */
  lastTriedBy: Instant;
  tx: TransactionContext;
}

export interface WaitingInvoiceInput {
  id: string;
  /** The try that asks; a later one owns the row. Null: never tried. */
  triedAt: Instant | null;
  tx: TransactionContext;
}

export interface SaveInvoiceStateInput {
  id: string;
  next: InvoiceRowState;
  tx: TransactionContext;
}

export interface ListOpenInvoicesInput extends InvoicesOfProviderInput {
  /** Sent, or asked to be cancelled, since then; or before it. */
  boundary: Instant;
  side: 'since' | 'before';
}

export interface ListLateInvoicesInput {
  createdBy: Instant;
}

export interface MarkUnpaidReportedInput {
  ids: string[];
  at: Instant;
}

export interface FindInvoicesInput extends InvoicesOfProviderInput {
  ids: string[];
}

export interface ListLiveInvoicesInput {
  billIds: string[];
}

/** An invoice of ours that a report names by its Bill. */
export type InvoiceOfBill = Pick<StoredServiceInvoice, 'id' | 'billId'>;

export interface ServiceInvoiceRepository {
  /**
   * Bills the job invoices: qualifying ones with no row, or with no live row,
   * the newest cancelled and the payment learnt after the last cancellation
   * requested on any of its rows.
   */
  listBillsToInvoice(input: ListBillsToInvoiceInput): Promise<string[]>;
  /** Holds the Bill's row to the end of the transaction; false once it is gone. */
  lockBill(input: InvoiceBillInput): Promise<boolean>;
  /** Adds the job's `waiting` row, only while the Bill still is one to invoice. */
  addForJob(input: AddJobInvoiceInput): Promise<boolean>;
  /** Adds the operator's `waiting` row, on a Bill locked and checked; its id. */
  addForOperator(input: AddOperatorInvoiceInput): Promise<string>;
  /** Notes the operator's request to cancel, on a Bill locked and checked. */
  requestCancellation(input: RequestCancellationInput): Promise<void>;
  /** The Bill's invoice: its live row, else its newest. */
  findBillInvoice(
    input: InvoiceBillInput,
  ): Promise<StoredServiceInvoice | null>;
  findBillForOperator(
    input: InvoiceBillInput,
  ): Promise<OperatorInvoiceBill | null>;
  /** Paid Bills above R$ 0 whose invoice is refused, by month. */
  listRefusedBills(): Promise<string[]>;
  /** Every `waiting` row: never tried first, then the oldest try. */
  listWaiting(input: InvoicesOfProviderInput): Promise<InvoiceOfBill[]>;
  findBill(input: InvoiceBillInput): Promise<InvoiceBill | null>;
  /** Every try of a Bill, oldest first. */
  listOfBill(input: InvoiceBillInput): Promise<StoredServiceInvoice[]>;
  /** Notes a try; false when another holds the row. */
  claim(input: ClaimInvoiceInput): Promise<boolean>;
  /** Removes a `waiting` row that is still this try's. */
  removeWaiting(input: WaitingInvoiceInput): Promise<boolean>;
  /** Marks refused a `waiting` row that is still this try's. */
  refuseWaiting(input: WaitingInvoiceInput): Promise<boolean>;
  /**
   * Writes a provider's answer, unless the row holds a later one. A row that
   * moves to another invoice may be reported as valid on an unpaid Bill again.
   */
  saveState(input: SaveInvoiceStateInput): Promise<boolean>;
  /** `sent`, or `authorised` with a cancellation in progress; longest unread first. */
  listOpen(input: ListOpenInvoicesInput): Promise<StoredServiceInvoice[]>;
  /** Authorised on a Bill not paid, and not reported since it stopped being paid. */
  listValidOnUnpaidBills(): Promise<InvoiceOfBill[]>;
  markUnpaidReported(input: MarkUnpaidReportedInput): Promise<void>;
  /** Not authorised yet; a refused one while its paid Bill has no live or newer one. */
  listLate(input: ListLateInvoicesInput): Promise<InvoiceOfBill[]>;
  hasAny(input: InvoicesOfProviderInput): Promise<boolean>;
  findMany(input: FindInvoicesInput): Promise<StoredServiceInvoice[]>;
  /** The `sent` and `authorised` rows of these Bills. */
  listLiveOfBills(
    input: ListLiveInvoicesInput,
  ): Promise<StoredServiceInvoice[]>;
}
