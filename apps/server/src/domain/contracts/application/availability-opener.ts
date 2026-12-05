import type {
  AvailabilityCheckId,
  ChurchId,
  CycleId,
  MinistryId,
} from '../../branded-ids';
import type { ScheduleAskRefusal } from '../../services/scheduling/schedule-asking.types';
import type {
  AskRecordRow,
  AvailabilityCheckRepository,
} from '@/domain/contracts/infrastructure/availability-check.repository';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';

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
  /** The caller's transaction: the opener never opens its own. */
  tx: TransactionContext;
}

/** One check the opener created, reopened or withdrew. */
export interface OpenedCheck {
  checkId: AvailabilityCheckId;
  ministryMembershipId: string;
}

/** What the opener did in one still-asking Schedule; each list in no set order. */
export interface ScheduleOpening {
  cycleId: CycleId;
  created: OpenedCheck[];
  /** Withdrawn checks back to not confirmed yet, their answers kept. */
  reopened: OpenedCheck[];
  withdrawn: OpenedCheck[];
}

export interface OpenAvailabilityResult {
  /** Every still-asking Schedule it looked at, by Cycle id. */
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
  /** Why the Schedule is not asking; null while it is. */
  refusal: ScheduleAskRefusal | null;
  /** The Schedule's ask record; null until it is asked. */
  askRecord: AskRecordRow | null;
}

export interface SettleScheduleInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  ministryMembershipIds: string[];
  path: AvailabilityOpenerPath;
  tx: TransactionContext;
}

/**
 * Opens availability checks for Schedules that are still asking: an ask
 * record, a Sent Cycle that has not ended, and not at the published stage.
 * Per Schedule and per given Ministry Membership, eligible meaning it holds a
 * Role that a Shift the Ministry serves in that Cycle needs:
 * - eligible with no live check: reopens its withdrawn check if it has one
 *   (`settle` only), otherwise creates one;
 * - not eligible with a live check: withdraws it (`settle` only).
 * It never enqueues a Notification: each caller picks the heads-up from what
 * it returns.
 *
 * Lock order, for every caller: the Ministry share lock, then the Schedule
 * lock (its MinistryParticipations, the lock Ask, Remind and Publish take),
 * Schedules in Cycle id order, and only then any Ministry Membership share
 * lock. The opener takes the first two itself and re-reads whether the
 * Schedule is still asking after the lock, so a call racing a Publish lands
 * wholly before or after it. A caller that has already locked a membership
 * row must take the Schedule locks first (through `lockAskingSchedule`) or
 * it can deadlock against Ask.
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
}

export interface DbAvailabilityOpenerDependencies {
  availabilityCheckRepository: AvailabilityCheckRepository;
  participationRepository: MinistryParticipationRepository;
  cycleRepository: CycleRepository;
  ministryRepository: MinistryRepository;
  churchRepository: ChurchRepository;
}
