import type { CalendarDay, Instant } from '@lunalabs/time';
import type {
  PaidWith,
  PaymentProviderName,
  ProviderChargeStatus,
  ProviderCustomerReference,
  ProviderPayer,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type {
  BillStatus,
  NewPayment,
  RecordedPayment,
} from '@/modules/billing/domain/services/payment/charge-payment.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** An unpaid Bill of a Church that is owed through a charge. */
export interface ChargeableBill {
  billId: string;
  churchId: ChurchId;
  totalCentavos: number;
  dueOn: CalendarDay;
  /** The Church's time zone: "today" for the provider due day. */
  timeZone: string;
  /** From the Bill's payer snapshot: only the name and the document. */
  payer: ProviderPayer;
}

export interface ListChargeableBillsInput {
  /** The provider's smallest charge: a Bill below it is never charged. */
  minimumChargeCents: number;
  limit: number;
  /** The last Bill of the batch before; omitted for the first batch. */
  after?: string;
}

export interface FindChargeableBillInput {
  billId: string;
  minimumChargeCents: number;
}

export interface FindCustomerInput {
  churchId: ChurchId;
  provider: PaymentProviderName;
  tx?: TransactionContext;
}

export interface SaveCustomerInput {
  churchId: ChurchId;
  provider: PaymentProviderName;
  customer: ProviderCustomerReference;
  noticesCheckedAt: Instant;
}

/** Saved, or the Church was deleted while the provider created its customer. */
export type SaveCustomerOutcome = 'saved' | 'church-gone';

export interface LockBillInput {
  billId: string;
  tx: TransactionContext;
}

/** A Bill as a payment sees it, locked for the change. */
export interface LockedBill {
  billId: string;
  /** Null once the Church was deleted whole: the Bill stays for our books. */
  churchId: ChurchId | null;
  status: BillStatus;
  totalCentavos: number;
  /** The Bill's month, its 1st: an anomaly report names it. */
  month: CalendarDay;
}

/**
 * Ordinary: the payer chooses Pix, boleto or card. Pix Automático: settled
 * by the payer's bank through the Church's authorization (spec #1551
 * section 8).
 */
export type ChargeKind = 'ordinary' | 'pix-automatic';

/** A charge as we keep it. */
export interface StoredCharge {
  id: string;
  billId: string;
  provider: PaymentProviderName;
  /** The provider's id for the charge. */
  reference: string;
  kind: ChargeKind;
  /** Our id of the authorization a Pix Automático charge goes through. */
  authorizationId: string | null;
  state: ProviderChargeStatus;
}

export interface SaveChargeInput {
  billId: string;
  provider: PaymentProviderName;
  reference: string;
  state: ProviderChargeStatus;
  createdAt: Instant;
  /** When the provider read that answered the state began. */
  readAt: Instant;
  /** Ordinary when omitted. */
  kind?: ChargeKind;
  /** Our id of the authorization, for a Pix Automático charge. */
  authorizationId?: string;
  tx: TransactionContext;
}

export interface FindChargeInput {
  provider: PaymentProviderName;
  reference: string;
  tx?: TransactionContext;
}

export interface FindPayableChargeInput {
  billId: string;
  tx?: TransactionContext;
}

export interface FindPaidChargeInput {
  billId: string;
}

export interface SetChargeStateInput {
  chargeId: string;
  state: ProviderChargeStatus;
  /** When we learnt it; kept as the cancel's time for a cancelled charge. */
  at: Instant;
  /** When the provider read that answered the state began. */
  readAt: Instant;
  tx: TransactionContext;
}

export interface ListHistoryInput {
  billId: string;
  tx: TransactionContext;
}

export interface AddHistoryInput {
  billId: string;
  chargeId: string;
  payments: NewPayment[];
  learntAt: Instant;
  tx: TransactionContext;
}

export interface MarkBillPaidInput {
  billId: string;
  paidOn: CalendarDay;
  paidWith: PaidWith | null;
  learntAt: Instant;
  tx: TransactionContext;
}

export interface WaiveBillInput {
  billId: string;
  /** Our id of the charge the Waiver cancelled at the provider; null with none. */
  chargeId: string | null;
  tx: TransactionContext;
}

export interface ReopenBillInput {
  billId: string;
  at: Instant;
  tx: TransactionContext;
}

export interface ListPayableChargesInput {
  provider: PaymentProviderName;
  limit: number;
  /** The last charge of the batch before; omitted for the first batch. */
  after?: string;
}

export interface ListCancelledChargesInput {
  provider: PaymentProviderName;
  /** Cancelled on or after this moment. */
  since: Instant;
  limit: number;
  /** The last charge of the batch before; omitted for the first batch. */
  after?: string;
}

export interface FindChurchBillInput {
  churchId: ChurchId;
  billId: string;
}

/** A Church's own Bill, as Pagar agora reads it. */
export interface ChurchBill {
  billId: string;
  status: BillStatus;
  totalCentavos: number;
  timeZone: string;
}

/**
 * Billing's charges, its customers at the provider and each Bill's payment
 * history (spec #1551 sections 3 and 6). A Bill with no Church is never
 * charged and is no Church's.
 */
export interface ChargeRepository {
  /**
   * Unpaid Bills of a Church, with a payer and at least the minimum, that
   * have no payable charge, by id.
   */
  listChargeableBills(
    input: ListChargeableBillsInput,
  ): Promise<ChargeableBill[]>;
  /** The same question for one Bill; null when it is not chargeable. */
  findChargeableBill(
    input: FindChargeableBillInput,
  ): Promise<ChargeableBill | null>;
  /** The Church's customer at the provider; null for none yet. */
  findCustomer(
    input: FindCustomerInput,
  ): Promise<ProviderCustomerReference | null>;
  /**
   * Writes the Church's customer, or the time its notices were checked;
   * writes nothing for a Church deleted meanwhile.
   */
  saveCustomer(input: SaveCustomerInput): Promise<SaveCustomerOutcome>;
  /**
   * The Bill's Church, read without a lock, so a payment can take the
   * Church's lock before the Bill's; null for a Bill we don't have, or one
   * whose Church was deleted.
   */
  findBillChurch(input: LockBillInput): Promise<ChurchId | null>;
  /** Locks the Bill for a payment change; null for a Bill we don't have. */
  lockBill(input: LockBillInput): Promise<LockedBill | null>;
  /** Writes the charge, or answers the one already kept with its reference. */
  saveCharge(input: SaveChargeInput): Promise<StoredCharge>;
  findCharge(input: FindChargeInput): Promise<StoredCharge | null>;
  /** The Bill's one payable charge; null with none. */
  findPayableCharge(
    input: FindPayableChargeInput,
  ): Promise<StoredCharge | null>;
  /**
   * The charge that paid the Bill: the one still paid first, then the newest
   * whose money went back in part or is disputed; null with none.
   */
  findPaidCharge(input: FindPaidChargeInput): Promise<StoredCharge | null>;
  /**
   * Writes the state and its read's moment, unless the charge holds a newer
   * read's: false then. A cancelled charge keeps when it was first learnt
   * cancelled. Under the Bill's lock, as every state write.
   */
  setChargeState(input: SetChargeStateInput): Promise<boolean>;
  /**
   * The Bill's payment history, of every charge, oldest first: by when we
   * learnt it, then the day it happened.
   */
  listHistory(input: ListHistoryInput): Promise<RecordedPayment[]>;
  addHistory(input: AddHistoryInput): Promise<void>;
  /** The payer paid: the day they paid, apart from when we learnt it. */
  markBillPaid(input: MarkBillPaidInput): Promise<void>;
  /**
   * A paid Bill goes back to unpaid, keeping when. A "Payment confirmed" that
   * still waited for its Service Invoice is dropped.
   */
  reopenBill(input: ReopenBillInput): Promise<void>;
  /**
   * Forgives the Bill as waived only while it is unpaid, no charge of it is
   * payable, and `chargeId` (when given) is cancelled: true when it did.
   */
  waiveBill(input: WaiveBillInput): Promise<boolean>;
  /**
   * Every payable charge, whatever its Bill's status, by charge id, for
   * reconciliation: a payable charge on a Bill nobody owes is cancelled.
   */
  listPayableCharges(input: ListPayableChargesInput): Promise<StoredCharge[]>;
  /**
   * The charges we cancelled since a moment, by charge id, for
   * reconciliation: a late payment on one is learnt without its webhook.
   */
  listCancelledCharges(
    input: ListCancelledChargesInput,
  ): Promise<StoredCharge[]>;
  /** The Church's Bill with that id; null for another Church's or none. */
  findChurchBill(input: FindChurchBillInput): Promise<ChurchBill | null>;
}
