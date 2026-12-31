import type { AvailabilityCheckId } from '../../branded-ids/availability-check-id';
import type { ScheduleAskRefusal } from '../../services/scheduling/schedule-asking.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type {
  AskRecordRow,
  AvailabilityCheckRepository,
} from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/**
 * Which checks a call may touch:
 * - `create`: only creates the missing checks of eligible memberships. A
 *   withdrawn check stays withdrawn and no live check is withdrawn.
 * - `settle`: also reopens an eligible membership's withdrawn check and
 *   withdraws a live check of a membership that is no longer eligible.
 */
export type AvailabilityOpenerPath = 'create' | 'settle';

export interface OpenAvailabilityInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Ministry Memberships of that Ministry to settle. */
  ministryMembershipIds: string[];
  /** Only this Schedule; omitted: every Schedule of the Ministry still asking. */
  cycleId?: CycleId;
  path: AvailabilityOpenerPath;
  /**
   * With `settle`, also withdraws on a published Schedule whose Cycle has
   * not ended, where nothing is created or reopened: a Role loss reaches as
   * far as leaving the Ministry does.
   */
  withdrawOnPublished?: boolean;
  /** The caller's transaction: the opener never opens its own. */
  tx: TransactionContext;
}

/** One check the opener created, reopened or withdrew. */
export interface OpenedCheck {
  checkId: AvailabilityCheckId;
  ministryMembershipId: string;
  /** A reopened check moved here from the Volunteer's ended membership. */
  fromMinistryMembershipId?: string;
}

/** What the opener did in one still-asking Schedule; each list in no set order. */
export interface ScheduleOpening {
  cycleId: CycleId;
  cycleName: string;
  created: OpenedCheck[];
  /** Withdrawn checks back to not confirmed yet, their answers kept. */
  reopened: OpenedCheck[];
  withdrawn: OpenedCheck[];
}

export interface OpenAvailabilityResult {
  /**
   * Every still-asking Schedule it looked at, by Cycle id; with
   * `withdrawOnPublished`, also every published one of an unended Cycle.
   */
  schedules: ScheduleOpening[];
}

export interface LockAskingScheduleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  /** The Church Timezone, for whether the Cycle has ended. */
  timeZone: string;
  tx: TransactionContext;
}

export interface AskingScheduleLock {
  cycleName: string;
  /** Why the Schedule is not asking; null while it is. */
  refusal: ScheduleAskRefusal | null;
  /** The Schedule's ask record; null until it is asked. */
  askRecord: AskRecordRow | null;
}

export interface LockMinistrySchedulesForOpenerInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx: TransactionContext;
}

export interface ListPublishedSchedulesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx: TransactionContext;
}

/** A Schedule of the Ministry at the published stage, in a Cycle not ended. */
export interface PublishedScheduleCycle {
  cycleId: CycleId;
  cycleName: string;
}

export interface SettleScheduleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  cycleName: string;
  ministryMembershipIds: string[];
  path: AvailabilityOpenerPath;
  /** False on a published Schedule: only `settle`'s withdrawal applies. */
  asking: boolean;
  tx: TransactionContext;
}

/**
 * Opens availability checks for Schedules that are still asking: an ask
 * record, an Open Cycle that has not ended, and not at the published stage.
 * Per Schedule and per given Ministry Membership, eligible meaning it holds a
 * Role that a Shift the Ministry serves in that Cycle needs:
 * - eligible with no live check: reopens its withdrawn check if it has one
 *   (`settle` only), otherwise creates one. With none of its own, `settle`
 *   moves the Volunteer's latest withdrawn check of that Schedule from an
 *   ended membership onto it and reopens that: a rejoin gets its earlier
 *   check back, one check per (Cycle, Ministry Membership);
 * - not eligible with a live check: withdraws it (`settle` only).
 * It never enqueues a Notification: each caller picks the heads-up from what
 * it returns.
 *
 * Lock order, for every caller: the Ministry share lock, then the Schedule
 * lock (its MinistryParticipations, the lock Ask, Remind and Publish take),
 * Schedules in Cycle id order, and only then any Ministry Membership share
 * lock. The opener takes the first two itself and re-reads whether the
 * Schedule is still asking after the lock, so a call racing a Publish lands
 * wholly before or after it. A caller that locks a membership row (or the
 * Volunteer profile above it) before calling `open` must take the Schedule
 * locks first, through `lockMinistrySchedules`, or it can deadlock against
 * Ask, which share-locks memberships under the Schedule lock, and against
 * an Assignment, which share-locks them under its participation lock.
 */
export interface IAvailabilityOpener {
  open(input: OpenAvailabilityInput): Promise<OpenAvailabilityResult>;
  /**
   * Takes the Ministry share lock and the Schedule lock, then says whether
   * the Schedule is still asking. An archived Ministry or unknown Cycle
   * throws `NotFoundError`.
   */
  lockAskingSchedule(
    input: LockAskingScheduleInput,
  ): Promise<AskingScheduleLock>;
  /**
   * Takes the calendar lock an Event change takes, so several Ministries may
   * be locked in one transaction. Then the Ministry share lock and the
   * Schedule lock of every Cycle of the Ministry that is not past (asked or not, so an Ask that commits later
   * still serializes), in Cycle id order: the locks `open` will need, taken
   * before the caller locks any membership. An archived Ministry throws
   * `NotFoundError`.
   */
  lockMinistrySchedules(
    input: LockMinistrySchedulesForOpenerInput,
  ): Promise<void>;
  /**
   * The Ministry's Schedules at the published stage whose Cycle has not
   * ended in the Church Timezone, earliest Cycle first. Read under the
   * Schedule locks `lockMinistrySchedules` took, it agrees with `open`.
   */
  listPublishedSchedules(
    input: ListPublishedSchedulesInput,
  ): Promise<PublishedScheduleCycle[]>;
}

export interface DbAvailabilityOpenerDependencies {
  availabilityCheckRepository: AvailabilityCheckRepository;
  participationRepository: MinistryParticipationRepository;
  cycleRepository: CycleRepository;
  ministryRepository: MinistryRepository;
  churchRepository: ChurchRepository;
}
