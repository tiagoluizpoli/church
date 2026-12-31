import type { CalendarDay, Instant } from '@lunalabs/time';
import type {
  ChurchModule,
  ModuleRetentionMarks,
  RetentionWarning,
} from '../../entities/church-module';

export interface DecideRetentionInput {
  /** The Module answers the retention extension point. */
  hasShare: boolean;
  /** Null when the Church never turned the Module on. */
  record: ChurchModule | null;
  /** The period, already read and checked: 12 to 60. */
  months: number;
  paused: boolean;
  timeZone: string;
  at: Instant;
}

/** Why nothing is counted for this Module at all (decision 3, rules 0 to 3). */
export type RetentionSkipReason =
  | 'no-retention-share'
  | 'never-turned-on'
  | 'turn-off-waiting'
  | 'on'
  | 'already-deleted';

/** Why a Module that is counting waits (decision 3, rules 4 and 5). */
export type RetentionWaitReason =
  | 'first-warning-not-due'
  | 'first-warning-not-counted'
  | 'last-warning-not-due'
  | 'last-warning-not-counted'
  | 'day-not-reached'
  /** Due, but today is a 1st: nothing goes out or is deleted on a 1st. */
  | 'first-of-the-month';

export interface QueueWarningStep {
  step: 'queue-warning';
  warning: RetentionWarning;
  /** The day the warning names: the deletion day once it is stored today. */
  deletionOn: CalendarDay;
}

export interface DeleteStep {
  step: 'delete';
}

export interface WaitStep {
  step: 'wait';
  reason: RetentionWaitReason;
}

export type RetentionAction = QueueWarningStep | DeleteStep | WaitStep;

/** Paused: nothing is sent or deleted; `held` is what would be done. */
export interface PausedStep {
  step: 'paused';
  held: RetentionAction;
}

export type RetentionStep = RetentionAction | PausedStep;

/** The dates of one time off, in the Church's days. */
export interface RetentionClock {
  offSince: Instant;
  /** By the period, or frozen once the first warning counted. */
  deletionOn: CalendarDay;
  /** The first day the data may be deleted: later when a warning counted late. */
  deletesFrom: CalendarDay;
  firstWarningOn: CalendarDay;
  lastWarningOn: CalendarDay;
  /** The marks that count for this time off; empty when stored for another or dropped. */
  marks: ModuleRetentionMarks;
  /** A longer period moved the day: the stored warnings are dropped. */
  dropsMarks: boolean;
  /** The day Módulos names: only once the first warning counted. */
  toldDeletionOn: CalendarDay | null;
}

export interface SkippedRetention {
  status: 'skipped';
  reason: RetentionSkipReason;
}

export interface CountingRetention {
  status: 'counting';
  clock: RetentionClock;
  next: RetentionStep;
}

export type RetentionDecision = SkippedRetention | CountingRetention;

export interface DayInput {
  day: CalendarDay;
}

export interface DayOfInput {
  instant: Instant | null;
  timeZone: string;
}

export interface LaterByInput {
  day: CalendarDay | null;
  days: number;
}

export interface AddClampedMonthsInput {
  day: CalendarDay;
  months: number;
}

export interface LatestDayInput {
  days: readonly (CalendarDay | null)[];
}

export interface ClockOfInput {
  record: ChurchModule;
  months: number;
  timeZone: string;
}

export interface OnOrAfterInput {
  day: CalendarDay;
  from: CalendarDay;
}

export interface NamedDayInput {
  /** The day the stored marks make. */
  from: CalendarDay;
  todayIs: CalendarDay;
  /** Days the warning counts for. */
  days: number;
}

export interface NextActionInput {
  clock: RetentionClock;
  today: CalendarDay;
}

/** One warning being delivered: whose time off and queue attempt it is of. */
export interface RetentionWarningDayInput {
  /** Null when the Church has no record of the Module. */
  record: ChurchModule | null;
  warning: RetentionWarning;
  offSince: Instant;
  queuedAt: Instant;
  months: number;
  timeZone: string;
  at: Instant;
}

export interface SameInstantInput {
  left: Instant | null;
  right: Instant;
}

export interface RetentionViewInput {
  /** The Module answers the retention extension point. */
  hasShare: boolean;
  record: ChurchModule | null;
  months: number;
  timeZone: string;
  at: Instant;
}

export interface RetentionView {
  periodMonths: number;
  /** The day the data goes, as today stands; null unless the time off counts. */
  deletionOn: CalendarDay | null;
  /** The day the first counted warning named, as moved since; null before. */
  toldDeletionOn: CalendarDay | null;
  /** The day the data went, in the Church's time zone, for this time off. */
  deletedOn: CalendarDay | null;
}
