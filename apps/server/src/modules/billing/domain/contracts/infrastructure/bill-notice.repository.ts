import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillingTransactionalPayload } from '../../billing-transactional-email';
import type { BillIssuedFacts } from '../../services/bill/bill-issued-notice.types';
import type { AwaitedInvoice } from '../../services/invoice/payment-confirmed-step.types';
import type { PaymentProviderName } from './payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListBillsToTellInput {
  /** A batch's size and the last Bill of the batch before. */
  limit: number;
  after?: string;
}

/** A Bill whose "Bill issued" may be owed, with its payable charge's provider id. */
export interface BillToTell {
  billId: string;
  /** The Church's: the notice waits for 08:00 there (#2007). */
  timeZone: string;
  /** Null while the Bill has no payable charge. */
  chargeReference: string | null;
  /** A payable charge exists and the billing email is not yet sent. */
  emailOwed: boolean;
}

export interface BillNoticeInput {
  billId: string;
  tx: TransactionContext;
}

/** A Bill as its money notices read it, under its lock (spec #1551 section 9). */
export interface BillNotice extends BillIssuedFacts {
  billId: string;
  churchId: ChurchId | null;
  /** The Bill's month, its 1st. */
  month: CalendarDay;
  dueOn: CalendarDay;
  /** The payable charge's provider id now; null with none. */
  chargeReference: string | null;
  /** The Billing Profile's email now; null with none saved. */
  billingEmail: string | null;
}

export interface MarkBillNoticeInput extends BillNoticeInput {
  at: Instant;
}

export interface SetPaymentConfirmedWaitInput extends BillNoticeInput {
  /** When the payment was learnt; null once nothing waits. */
  since: Instant | null;
}

export interface ListWaitingPaymentsConfirmedInput {
  /** The start date while invoices are on; null while they are off. */
  opensOn: CalendarDay | null;
}

export interface FindWaitingPaymentConfirmedInput
  extends ListWaitingPaymentsConfirmedInput,
    BillNoticeInput {}

/** The invoice a "Payment confirmed" waits for, and how to ask for its PDF. */
export interface WaitedForInvoice extends AwaitedInvoice {
  /** The one it was made for: no other provider can be asked about it. */
  provider: PaymentProviderName;
  /** The provider's id for it; null before it was sent. */
  providerInvoiceId: string | null;
}

/** A paid Bill of a Church whose "Payment confirmed" waits (spec #1553, section 8). */
export interface WaitingPaymentConfirmed {
  billId: string;
  churchId: ChurchId;
  /** The day the payer paid. */
  paidOn: CalendarDay;
  waitsSince: Instant;
  /** The Billing Profile's email now; null with none saved. */
  billingEmail: string | null;
  /** The Bill's live row, else its newest; null with none. */
  invoice: WaitedForInvoice | null;
  /** Invoices are on and the Bill qualifies: the job will make its row. */
  willBeIssued: boolean;
}

export interface EnqueueTransactionalEmailInput {
  churchId: ChurchId;
  payload: BillingTransactionalPayload;
  tx: TransactionContext;
}

/** The Bills' money notices: which are owed, and Billing's Transactional emails. */
export interface BillNoticeRepository {
  /**
   * Unpaid Bills of a Church, above R$ 0, not yet told of, or told of but
   * with their billing email owed and a payable charge; by id.
   */
  listBillsToTell(input: ListBillsToTellInput): Promise<BillToTell[]>;
  /** Locks the Bill; null for one that doesn't exist. */
  lockBillNotice(input: BillNoticeInput): Promise<BillNotice | null>;
  markIssuedTold(input: MarkBillNoticeInput): Promise<void>;
  markIssuedEmailed(input: MarkBillNoticeInput): Promise<void>;
  /** The Bill issued email is owed again: the one queued never went. */
  clearIssuedEmailed(input: BillNoticeInput): Promise<void>;
  /** Every one waiting, longest first, then by Bill id. */
  listWaitingPaymentsConfirmed(
    input: ListWaitingPaymentsConfirmedInput,
  ): Promise<WaitingPaymentConfirmed[]>;
  /** This Bill's; null when it is not paid now, has no Church or doesn't wait. */
  findWaitingPaymentConfirmed(
    input: FindWaitingPaymentConfirmedInput,
  ): Promise<WaitingPaymentConfirmed | null>;
  setPaymentConfirmedWait(input: SetPaymentConfirmedWaitInput): Promise<void>;
  /** Queues one Transactional email outbox row, due now, in the change's transaction. */
  enqueueTransactionalEmail(
    input: EnqueueTransactionalEmailInput,
  ): Promise<void>;
}
