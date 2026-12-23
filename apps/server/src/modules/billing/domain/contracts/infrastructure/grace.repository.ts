import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListUnpaidDueInput {
  churchId: ChurchId;
  /** Bills due on or before `at`'s day, in the Church's time zone. */
  at: Instant;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** The Bill's newest Grace timeline row; the rule uses it for its own start only. */
export interface StoredGraceTimeline {
  startsOn: CalendarDay;
  lastNoticeSentAt: Instant | null;
  namedLockOn: CalendarDay | null;
}

/** An unpaid Bill as the overdue rule reads it, instants not yet made days. */
export interface UnpaidDueBill {
  billId: string;
  /** The month it covers: its 1st. */
  month: CalendarDay;
  totalCentavos: number;
  dueOn: CalendarDay;
  hasPayer: boolean;
  /** When a payer was given to it after issue; null when issued with one, or with none. */
  payerAttachedAt: Instant | null;
  firstChargeAt: Instant | null;
  /** When we learnt the refund or lost chargeback that last reopened it. */
  backToUnpaidAt: Instant | null;
  timeline: StoredGraceTimeline | null;
}

export interface UnpaidDueBills {
  /** The Church's time zone; any with no Bill listed. */
  timeZone: string | null;
  /** Whether any paid Module of the Church is on (a Lock would have something to lock). */
  hasPaidModuleOn: boolean;
  /** Oldest due day first. */
  bills: UnpaidDueBill[];
}

/** What the overdue rule and the Grace Period read (spec #1552, sections 5 and 6). */
export interface GraceRepository {
  /**
   * The Church's unpaid Bills due by today, in one statement through the
   * unpaid-Bill index: a Church with nothing due reads one empty answer.
   */
  listUnpaidDue(input: ListUnpaidDueInput): Promise<UnpaidDueBills>;
}
