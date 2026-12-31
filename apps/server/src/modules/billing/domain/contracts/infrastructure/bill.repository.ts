import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';
import type {
  PaidWith,
  PaymentProviderName,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { StoredBillStatus } from '@/modules/billing/domain/services/bill/bill-standing.types';
import type { IssuedBill } from '@/modules/billing/domain/services/bill/issued-bill.types';
import type { BilledThisMonth } from '@/modules/billing/domain/services/bill/next-bill.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindBilledMonthInput {
  churchId: ChurchId;
  /** The month's 1st, in the Church's time zone. */
  month: CalendarDay;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface SaveBilledMonthInput {
  churchId: ChurchId;
  /** The month's 1st, in the Church's time zone. */
  month: CalendarDay;
  /** Null when there was nothing to bill. */
  bill: IssuedBill | null;
  settledAt: Instant;
  tx: TransactionContext;
}

export interface ListChurchesToBillInput {
  /** Each Church's month is the one `at` falls in, in its time zone. */
  at: Instant;
  limit: number;
  /** The last Church of the batch before; omitted for the first batch. */
  after?: ChurchId;
}

export interface AttachPayerInput {
  churchId: ChurchId;
  payer: BillingProfile;
  /** Kept on each Bill as `payerAttachedAt`. */
  at: Instant;
  tx: TransactionContext;
}

export interface FindChurchBillOfMonthInput {
  churchId: ChurchId;
  /** The month's 1st, in the Church's time zone. */
  month: CalendarDay;
}

export interface ListChurchBillsInput {
  churchId: ChurchId;
  /** Only months before this 1st, so a page starts after the last one shown. */
  before: CalendarDay;
  limit: number;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface ListUnpaidChurchBillsInput {
  churchId: ChurchId;
}

export interface FindChurchBillStatusInput {
  churchId: ChurchId;
  billId: string;
}

/** A line of a Bill, as the Church reads it. */
export interface ChurchBillLine {
  module: string;
  kind: 'full' | 'pro-rated';
  firstDay: CalendarDay;
  lastDay: CalendarDay;
  days: number;
  unitPriceReais: number;
  amountCentavos: number;
}

/** A Church's own Bill, as Faturamento reads it. */
export interface ChurchBillSummary {
  id: string;
  /** The month's 1st, in the Church's time zone. */
  month: CalendarDay;
  issuedAt: Instant;
  dueOn: CalendarDay;
  totalCentavos: number;
  status: StoredBillStatus;
  /** The day its payment counts, in the Church's time zone; null with none. */
  paidOn: CalendarDay | null;
  /** What it was paid with; null with no payment, or when unknown. */
  paidWith: PaidWith | null;
  forgivenReason: 'below_minimum' | 'waived' | null;
  /** It has a payer snapshot. */
  hasPayer: boolean;
  /** It has a payable charge at the provider. */
  hasPayableCharge: boolean;
  /** The provider of a charge of it that was paid; null with none. */
  paidThrough: PaymentProviderName | null;
  /** When a payer was given to it after issue; null when issued with one, or with none. */
  payerAttachedAt: Instant | null;
  /** When its first charge was created; null with none. */
  firstChargeAt: Instant | null;
  /** When we learnt the refund or lost chargeback that last reopened it. */
  backToUnpaidAt: Instant | null;
  /** By first day, then Module, then id. */
  lines: ChurchBillLine[];
}

/**
 * Each Church's Bills and Billed months. A month is written once, with its
 * Bill or none, and never recalculated (spec #1551, sections 3 and 4).
 */
export interface BillRepository {
  /** The month's Billed-month row and its Bill's lines; null without one. */
  findBilledMonth(input: FindBilledMonthInput): Promise<BilledThisMonth | null>;
  /** Writes the month's Bill, if any, its lines and its Billed-month row. */
  saveBilledMonth(input: SaveBilledMonthInput): Promise<void>;
  /**
   * Churches that reached the month `at` falls in, in their own time zone,
   * have no Billed-month row for it and were created before it started, by id.
   */
  listChurchesToBill(input: ListChurchesToBillInput): Promise<ChurchId[]>;
  /** Makes `payer` the payer of every unpaid Bill of the Church that never had one. */
  attachPayer(input: AttachPayerInput): Promise<number>;
  /** The Church's Bill of the month; null without one. */
  findChurchBillOfMonth(
    input: FindChurchBillOfMonthInput,
  ): Promise<ChurchBillSummary | null>;
  /** The stored status of one Bill of the Church; null for no such Bill of it. */
  findChurchBillStatus(
    input: FindChurchBillStatusInput,
  ): Promise<StoredBillStatus | null>;
  /** The Church's Bills before a month, latest first (one per month). */
  listChurchBills(input: ListChurchBillsInput): Promise<ChurchBillSummary[]>;
  /** Every unpaid Bill of the Church, whatever its month, latest first. */
  listUnpaidChurchBills(
    input: ListUnpaidChurchBillsInput,
  ): Promise<ChurchBillSummary[]>;
}
