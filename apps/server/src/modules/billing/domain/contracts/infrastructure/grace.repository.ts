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
  firstNoticeSentAt: Instant | null;
  reminderSentAt: Instant | null;
  lastNoticeSentAt: Instant | null;
  namedLockOn: CalendarDay | null;
  /**
   * The latest Lock day the last notice's stored bells name (#1918): null
   * while none arrived, or with none that names a day.
   */
  arrivedLockOn: CalendarDay | null;
  /** When `billing.apply-grace` asked Core for the Lock; once per timeline. */
  lockAskedAt: Instant | null;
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

export interface ListChurchesWithUnpaidDueInput {
  /** Bills due before `at`'s day in UTC: each Church's own day is read later. */
  at: Instant;
  /** A batch's size and the last Church of the batch before. */
  limit: number;
  after?: ChurchId;
}

export interface HasFailedAttemptNoticeSinceInput {
  churchId: ChurchId;
  billId: string;
  /** The timeline start: a failed attempt on it or later counts. */
  since: CalendarDay;
  tx: TransactionContext;
}

export interface HasTurnOffNoticeOnInput {
  churchId: ChurchId;
  /** A day in the Church's time zone. */
  day: CalendarDay;
  timeZone: string;
  tx: TransactionContext;
}

export interface RecordLockAskedInput {
  billId: string;
  /** The timeline whose Lock it was: a reopened Bill gets a new one. */
  startsOn: CalendarDay;
  at: Instant;
  /** The Lock's own transaction: both commit, or neither. */
  tx: TransactionContext;
}

/** The notice that went out; the last one keeps the Lock date it named. */
export type SentGraceNotice =
  | { stage: 'first' | 'reminder' }
  | { stage: 'last'; namedLockOn: CalendarDay };

export interface RecordGraceNoticeInput {
  billId: string;
  /** The timeline it belongs to: a reopened Bill gets a new one. */
  startsOn: CalendarDay;
  notice: SentGraceNotice;
  at: Instant;
  /** The notice's own transaction: both commit, or neither. */
  tx: TransactionContext;
}

export interface RecordDebtReminderInput {
  churchId: ChurchId;
  /** The month's 1st, in the Church's time zone. */
  month: CalendarDay;
  at: Instant;
  tx: TransactionContext;
}

/** What the overdue rule and the Grace Period read and write (spec #1552, sections 5 and 6). */
export interface GraceRepository {
  /**
   * Churches with an unpaid Bill whose due day has passed, read through the
   * unpaid-Bill index, never from every Church; by id. A Bill whose Church was
   * deleted is never listed.
   */
  listChurchesWithUnpaidDue(
    input: ListChurchesWithUnpaidDueInput,
  ): Promise<ChurchId[]>;
  /** Whether a "payment attempt failed" notice about the Bill was queued for an attempt since `since`. */
  hasFailedAttemptNoticeSince(
    input: HasFailedAttemptNoticeSinceInput,
  ): Promise<boolean>;
  /**
   * Whether a "Module turned off" notice of the Church was queued for a
   * turn-off that applied on `day`, requested or automatic: the 1st's debt
   * reminder never goes that day (spec #1552, section 6).
   */
  hasTurnOffNoticeOn(input: HasTurnOffNoticeOnInput): Promise<boolean>;
  /** Writes when the Lock was asked on the timeline its last notice wrote. */
  recordLockAsked(input: RecordLockAskedInput): Promise<void>;
  /** Writes when the notice went out on the Bill's timeline, creating the row. */
  recordGraceNotice(input: RecordGraceNoticeInput): Promise<void>;
  /** True when the month's row was written now; false when one already went. */
  recordDebtReminder(input: RecordDebtReminderInput): Promise<boolean>;
  /**
   * The Church's unpaid Bills due by today, in one statement through the
   * unpaid-Bill index: a Church with nothing due reads one empty answer.
   */
  listUnpaidDue(input: ListUnpaidDueInput): Promise<UnpaidDueBills>;
}
