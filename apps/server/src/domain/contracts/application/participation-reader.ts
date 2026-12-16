import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { RoleId } from '../../branded-ids/role-id';
import type { SectorId } from '../../branded-ids/sector-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { Assignment } from '../../entities/assignment';
import type { Cycle } from '../../entities/cycle';
import type { EventWithEventTimeBlocks } from '../../entities/event';
import type { EventTimeBlock } from '../../entities/event-time-block';
import type { MinistryAccessLevel } from '../../entities/ministry-membership';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { ParticipationEventTimeBlockInclusion } from '../../entities/participation-event-time-block-inclusion';
import type { Shift } from '../../entities/shift';
import type { ShiftRequirement } from '../../entities/shift-requirement';
import type { UnavailableShift } from '../../entities/unavailable-shift';
import type { EligibleVolunteerView } from './schedule-builder-reader';
import type { AssignmentRepository } from '@/domain/contracts/infrastructure/assignment.repository';
import type { AvailabilityCheckRepository } from '@/domain/contracts/infrastructure/availability-check.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { RoleRepository } from '@/domain/contracts/infrastructure/role.repository';
import type { SectorRepository } from '@/domain/contracts/infrastructure/sector.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { UnavailableShiftRepository } from '@/domain/contracts/infrastructure/unavailable-shift.repository';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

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
