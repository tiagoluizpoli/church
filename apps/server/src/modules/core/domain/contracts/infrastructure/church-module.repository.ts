import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  ChurchModule,
  RetentionWarning,
} from '../../entities/church-module';
import type { ModulesChangeClearance } from '@/modules/core/domain/services/modules/modules-change-clearance.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListChurchModulesInput {
  churchId: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** A Church where a turn-off or a Lock may apply, and its place among them. */
export interface ChurchTurningOff {
  churchId: ChurchId;
  /**
   * When its first one falls due, exactly as the database keeps it: the latest
   * time, or the earliest for a turn-off no look has found due yet.
   */
  firstLatestAt: string;
}

export interface ListChurchesTurningOffInput {
  /** Only a Church with a turn-off or a Lock that may apply by then. */
  at: Instant;
  limit: number;
  /** The last one of the batch before; omitted for the first batch. */
  after?: ChurchTurningOff;
}

export interface ListChurchesHeldForDebtInput {
  limit: number;
  /** The last one of the batch before; omitted for the first batch. */
  after?: ChurchId;
}

export interface SaveChurchModuleInput {
  churchId: ChurchId;
  module: string;
  /** Who the audit names. */
  actorId: UserId;
  /** Ties together the audit rows of one request or one run. */
  correlationId: string;
  at: Instant;
  /** Billing's answer to "before this Church's Modules change", in this `tx`. */
  clearance: ModulesChangeClearance;
  tx: TransactionContext;
}

/** Nobody is named when the User who asked for a waiting turn-off is gone. */
export interface SaveModuleOffInput
  extends Omit<SaveChurchModuleInput, 'actorId'> {
  actorId: UserId | null;
}

export interface SaveModuleTurnOffRequestInput extends SaveChurchModuleInput {
  appliesNotBefore: Instant;
  /** Null when it isn't due yet: the first look that finds it due sets it. */
  latestAt: Instant | null;
}

/** A write Billing asks for (spec #1552): it names nobody and is not audited. */
export type SaveModuleStateInput = Omit<
  SaveChurchModuleInput,
  'actorId' | 'correlationId'
>;

export interface SaveModuleLatestInput extends SaveModuleStateInput {
  /** The first due look's instant plus the cap. */
  latestAt: Instant;
}

/** A Module that is off in a Church, where the retention clock may run. */
export interface ModuleOffInChurch {
  churchId: ChurchId;
  module: string;
}

/** An off Module's record, with its Church's time zone for the retention rule. */
export interface OffModuleRecord extends ModuleOffInChurch {
  timeZone: string;
  record: ChurchModule;
}

export interface ListModulesOffInput {
  limit: number;
  /** The last one of the batch before; omitted for the first batch. */
  after?: ModuleOffInChurch;
}

/** The retention job's marks (spec #1555): no Module changes, so no clearance. */
export interface SaveRetentionMarkInput {
  churchId: ChurchId;
  module: string;
  /** The time off the mark is for: written only while it is still the current one. */
  offSince: Instant;
  tx: TransactionContext;
}

/** The rows each step of a retention deletion removed, added or reset, by name. */
export type ModuleDataDeletionRows = Record<string, number>;

export interface FindModuleRecordInput {
  churchId: ChurchId;
  module: string;
  tx: TransactionContext;
}

/** The deletion went through for this time off (spec #1555, decision 8). */
export interface SaveModuleDataDeletedInput extends SaveRetentionMarkInput {
  /** The deletion instant. */
  at: Instant;
  /** When each warning's Owner bell was stored, as read under the locks. */
  firstWarnedAt: Instant;
  lastWarnedAt: Instant;
  rows: ModuleDataDeletionRows;
  correlationId: string;
}

export interface SaveRetentionWarningQueuedInput
  extends SaveRetentionMarkInput {
  warning: RetentionWarning;
  /** The deletion day by the period, frozen with the first warning. */
  deletionOn: CalendarDay;
  at: Instant;
}

export interface SaveRetentionWarningCountedInput
  extends SaveRetentionMarkInput {
  warning: RetentionWarning;
  /** The queue attempt the bell is of: it counts only while that is the mark. */
  queuedAt: Instant;
  /** When the Owner's bell was stored. */
  at: Instant;
}

/**
 * Each Church's Modules, as stored. Every save runs after
 * `ChurchAccessRepository.lockChurch` in its `tx`, on a state read after that
 * lock, and writes its one audit row, except a turn-off that names nobody and
 * Billing's writes. Every save requires the clearance of Billing's "before this Church's Modules
 * change" for the Church in that `tx`, but the retention marks and the
 * deletion's mark, which change no Module; these saves are the only writes of `church_module` (the
 * module-writes guard, ADR-0029).
 */
export interface ChurchModuleRepository {
  /** The Church's records, by Module; a Module with none is off. */
  list(input: ListChurchModulesInput): Promise<ChurchModule[]>;
  /** The names of the Modules on in the Church, as stored now. */
  listOn(input: ListChurchModulesInput): Promise<string[]>;
  /**
   * Churches with a turn-off waiting that may apply at `at`, each once, in the
   * order they fall due.
   */
  listTurningOff(
    input: ListChurchesTurningOffInput,
  ): Promise<ChurchTurningOff[]>;
  /**
   * Churches with a Lock, a waiting Lock or an automatic turn-off waiting on
   * any Module, by id.
   */
  listHeldForDebt(input: ListChurchesHeldForDebtInput): Promise<ChurchId[]>;
  /** Every Module that is off, in every Church, by Church then Module. */
  listOff(input: ListModulesOffInput): Promise<OffModuleRecord[]>;
  /**
   * One Module's record with its Church's time zone, whatever its state; null
   * when the Church has no record of it.
   */
  findWithTimeZone(
    input: FindModuleRecordInput,
  ): Promise<OffModuleRecord | null>;
  /**
   * The off Module's data went in this time off: `data_deleted_at`, and one
   * `module_data_deleted` audit row with no actor, the retention job's. False,
   * writing nothing, when the Module is no longer off since `offSince`.
   */
  saveDataDeleted(input: SaveModuleDataDeletedInput): Promise<boolean>;
  /**
   * The warning is queued for this time off: only once. The first starts the
   * marks again; the last needs the first counted. False when nothing was
   * written: already queued, or no longer this time off.
   */
  saveRetentionWarningQueued(
    input: SaveRetentionWarningQueuedInput,
  ): Promise<boolean>;
  /**
   * The Owner's bell of a queued warning was stored: it counts from `at`,
   * once, and only for the time off it was queued for.
   */
  saveRetentionWarningCounted(
    input: SaveRetentionWarningCountedInput,
  ): Promise<void>;
  /** A longer period moved the day: the warnings stored for this time off go. */
  saveRetentionWarningsDropped(input: SaveRetentionMarkInput): Promise<void>;
  /** Writes the record when there is none. */
  saveOn(input: SaveChurchModuleInput): Promise<void>;
  /** Writes no audit row when it names nobody: the User who asked for it is gone. */
  saveOff(input: SaveModuleOffInput): Promise<void>;
  /**
   * The turn-off waits from `at`, applies no earlier than `appliesNotBefore`
   * and no later than `latestAt`; the Module stays on.
   */
  saveTurnOffRequest(input: SaveModuleTurnOffRequestInput): Promise<void>;
  /** Nothing waits any more. Whether the Module is on isn't written. */
  saveTurnOffCancellation(input: SaveChurchModuleInput): Promise<void>;
  /**
   * The latest time of the waiting turn-off, only while it has none: a later
   * look, or two at once, never move it.
   */
  saveTurnOffLatest(input: SaveModuleLatestInput): Promise<void>;
  /**
   * Billing's turn-off: it waits from `at`, applies from `at` and no later than
   * `latestAt`. Only on a Module that is on with no turn-off waiting.
   */
  saveAutomaticTurnOffRequest(input: SaveModuleLatestInput): Promise<void>;
  /**
   * A Lock waits from `at` until `latestAt`, the two set together. Only on a
   * Module that is on, unlocked, with no Lock waiting: asking again moves
   * nothing.
   */
  saveLockRequest(input: SaveModuleLatestInput): Promise<void>;
  /** Locked since `at`; the waiting Lock is gone. */
  saveLocked(input: SaveModuleStateInput): Promise<void>;
  /**
   * Unlocked: no Lock, no waiting Lock and no automatic turn-off waiting. A
   * requested turn-off stays, and a Module that is off stays off.
   */
  saveUnlocked(input: SaveModuleStateInput): Promise<void>;
}
