import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { Assignment } from '../../entities/assignment';
import type { ScheduleAssignmentSnapshot } from '../../schedule-last-told';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface SnapshotAssignmentInput {
  churchId: ChurchId;
  assignment: Assignment;
  tx: TransactionContext;
}

/** A Schedule: one Ministry's part of one Cycle. */
export interface ScheduleBaselineKey {
  ministryId: MinistryId;
  cycleId: CycleId;
}

/** An Assignment frozen as a Volunteer is told it, named by its Schedule. */
export interface ScheduledAssignmentSnapshot extends ScheduleBaselineKey {
  snapshot: ScheduleAssignmentSnapshot;
}

export interface RecordToldChangeInput extends ScheduleBaselineKey {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  /** The Assignment the Volunteer was told they left. */
  removedAssignmentId?: AssignmentId;
  /** Where the Volunteer was told they now serve; replaces a told entry of the same Assignment. */
  told?: ScheduleAssignmentSnapshot;
  tx: TransactionContext;
}

export interface FindToldInput extends ScheduleBaselineKey {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  assignmentId: AssignmentId;
  tx: TransactionContext;
}

/**
 * The Schedule's last-told baseline: what each Volunteer was last told about
 * their Assignments, which the next schedule updated compares against.
 */
export interface IScheduleBaseline {
  /** The Assignment's facts as a Volunteer is told them, with its Schedule. */
  snapshot(
    input: SnapshotAssignmentInput,
  ): Promise<ScheduledAssignmentSnapshot>;
  /**
   * Writes a change the Volunteer was already told about into their last-told
   * Schedule, so the next schedule updated leaves it out. Their other untold
   * changes stay. A Schedule nobody has been told yet is left alone.
   */
  recordTold(input: RecordToldChangeInput): Promise<void>;
  /** What the Volunteer was last told about the Assignment; undefined when never told. */
  findTold(
    input: FindToldInput,
  ): Promise<ScheduleAssignmentSnapshot | undefined>;
}

export interface ScheduleBaselineDependencies {
  eventRepository: EventRepository;
  participationRepository: MinistryParticipationRepository;
  roleRepository: RoleRepository;
  shiftRepository: ShiftRepository;
}
