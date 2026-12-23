import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';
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
}
