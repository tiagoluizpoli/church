import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillingTransactionalPayload } from '../../billing-transactional-email';
import type { BillIssuedFacts } from '../../services/bill/bill-issued-notice.types';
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
  /** Queues one Transactional email outbox row, due now, in the change's transaction. */
  enqueueTransactionalEmail(
    input: EnqueueTransactionalEmailInput,
  ): Promise<void>;
}
