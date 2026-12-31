import type { Assignment } from '../../entities/assignment';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { ParticipationEventTimeBlockInclusion } from '../../entities/participation-event-time-block-inclusion';
import type { Shift } from '../../entities/shift';
import type { ShiftRequirement } from '../../entities/shift-requirement';
import type { UnavailableShift } from '../../entities/unavailable-shift';
import type { EligibleVolunteerView } from './schedule-builder-reader';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { SectorRepository } from '@/modules/core/domain/contracts/infrastructure/sector.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { Cycle } from '@/modules/core/domain/entities/cycle';
import type { EventWithEventTimeBlocks } from '@/modules/core/domain/entities/event';
import type { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import type { MinistryAccessLevel } from '@/modules/core/domain/entities/ministry-membership';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AvailabilityCheckRepository } from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export type AvailabilityCheckStateValue = 'pending' | 'confirmed';

export interface GetOrCreateParticipationsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  eventIds: EventWithEventTimeBlocks['event']['id'][];
  tx: TransactionContext;
}

export interface LoadParticipationContentsInput {
  churchId: ChurchId;
  participations: MinistryParticipation[];
  tx: TransactionContext;
}

/** Core's block and every Ministry's people needed on it. */
export interface StaffedEventTimeBlock {
  eventTimeBlock: EventTimeBlock;
  blockRequirements: ShiftRequirement[];
}

/** What one participation holds, each list in its single-participation read's order. */
export interface ParticipationContents {
  inclusions: ParticipationEventTimeBlockInclusion[];
  shifts: Shift[];
  requirements: ShiftRequirement[];
  marks: UnavailableShift[];
  assignments: Assignment[];
}

/**
 * Per-volunteer membership facts read once per cycle/shift lookup and reused
 * across every shift — qualification and ministry-wide access level.
 */
export interface VolunteerMembershipInfo {
  qualifiedRoleIds: string[];
  ministryAccessLevel: MinistryAccessLevel;
}

export interface ListVolunteerMembershipInfoInput {
  churchId: ChurchId;
  ministryId: MinistryParticipation['ministryId'];
  tx?: TransactionContext;
}

export interface LoadCheckStatesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: Cycle['id'];
  tx?: TransactionContext;
}

export interface LoadCandidateFactsInput {
  churchId: ChurchId;
  volunteerIds: VolunteerId[];
  tx?: TransactionContext;
}

export interface CandidateFacts {
  activeAssignments: Assignment[];
  assignmentShiftsById: Map<string, Shift>;
  unavailableShiftKeys: Set<string>;
  conflictDetails: Map<
    string,
    Omit<NonNullable<EligibleVolunteerView['conflict']>, 'assignmentId'>
  >;
}

export interface HeadcountPlace {
  sectorId: SectorId;
  roleId: RoleId;
}

export interface AssertMinistryHeadcountsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  headcounts: HeadcountPlace[];
  tx: TransactionContext;
}

export interface DbParticipationReaderDependencies {
  assignmentRepository: AssignmentRepository;
  availabilityCheckRepository: AvailabilityCheckRepository;
  ministryRepository: MinistryRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  participationRepository: MinistryParticipationRepository;
  roleRepository: RoleRepository;
  sectorRepository: SectorRepository;
  shiftRepository: ShiftRepository;
  unavailableShiftRepository: UnavailableShiftRepository;
  volunteerRepository: VolunteerRepository;
}

export interface IParticipationReader {
  /**
   * The Ministry's participation in each Event, in `eventIds` order. The
   * missing ones are created in one insert; new use, so refused for an
   * archived Ministry.
   */
  getOrCreateParticipations(
    input: GetOrCreateParticipationsInput,
  ): Promise<MinistryParticipation[]>;
  /** Every participation's contents in five reads, keyed by participation id. */
  loadParticipationContents(
    input: LoadParticipationContentsInput,
  ): Promise<Map<string, ParticipationContents>>;
  /** Availability check state per Volunteer id for one Ministry and Cycle. */
  loadCheckStates(
    input: LoadCheckStatesInput,
  ): Promise<Map<string, AvailabilityCheckStateValue>>;
  listVolunteerMembershipInfo(
    input: ListVolunteerMembershipInfoInput,
  ): Promise<Map<string, VolunteerMembershipInfo>>;
  loadCandidateFacts(input: LoadCandidateFactsInput): Promise<CandidateFacts>;
  assertMinistryHeadcounts(input: AssertMinistryHeadcountsInput): Promise<void>;
}
