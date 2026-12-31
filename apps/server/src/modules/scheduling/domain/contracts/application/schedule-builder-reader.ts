import type { ObjectStorage } from '@lunalabs/file-storage';
import type { Instant } from '@lunalabs/time';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { Assignment } from '../../entities/assignment';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { Shift } from '../../entities/shift';
import type { ShiftRequirement } from '../../entities/shift-requirement';
import type { UnavailableShift } from '../../entities/unavailable-shift';
import type {
  CandidateFacts,
  IParticipationReader,
  StaffedEventTimeBlock,
  VolunteerMembershipInfo,
} from './participation-reader';
import type { IScheduleChangeReader } from './schedule-change-reader';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { Cycle } from '@/modules/core/domain/entities/cycle';
import type {
  Event,
  EventWithEventTimeBlocks,
} from '@/modules/core/domain/entities/event';
import type { MinistryAccessLevel } from '@/modules/core/domain/entities/ministry-membership';
import type { Volunteer } from '@/modules/core/domain/entities/volunteer';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface GetCycleBuilderDataInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
  userId: UserId;
}

export interface CycleBuilderShiftView {
  shift: Shift;
  requirements: CycleBuilderRequirementView[];
  assignments: CycleBuilderAssignmentView[];
  eligibleVolunteers: EligibleVolunteerView[];
}

export interface CycleBuilderAssignmentView {
  assignment: Assignment;
  lateMark: boolean;
}

/** A requirement as the Cycle Builder read returns it. */
export interface CycleBuilderRequirementView {
  requirement: ShiftRequirement;
}

export interface CycleBuilderEventTimeBlockView extends StaffedEventTimeBlock {
  included: boolean;
  /** The block or its Event was cancelled: read-only, asks for nobody. */
  cancelled: boolean;
  shifts: CycleBuilderShiftView[];
}

export interface CycleBuilderEventView {
  participation: MinistryParticipation;
  event: Event;
  eventTimeBlocks: CycleBuilderEventTimeBlockView[];
}

export interface CycleBuilderRoleOption {
  id: RoleId;
  name: string;
}

export interface CycleBuilderView {
  affectedVolunteerCount: number;
  cycle: Cycle;
  events: CycleBuilderEventView[];
  /** Each listed Volunteer's Account photo address; null without one. */
  photoUrls: Map<VolunteerId, string | null>;
  roles: CycleBuilderRoleOption[];
}

export interface EligibleVolunteerView {
  volunteerId: VolunteerId;
  volunteerName: string;
  answerState: 'available' | 'unanswered' | 'not_asked' | 'unavailable';
  conflict: {
    assignmentId: string;
    ministryName: string;
    eventTitle: string;
    startTime: Instant;
    endTime: Instant;
  } | null;
  lastServedAt?: Instant;
  /**
   * Every role this volunteer is qualified for in the ministry — not only the
   * roles the current shift requires. The builder shows it as the member's
   * standing skill set, so narrowing it to the shift would make the same person
   * read differently from one event time block to the next.
   */
  qualifiedRoleIds: string[];
  /** This volunteer's ministry-wide Ministry Access Level. */
  ministryAccessLevel: MinistryAccessLevel;
}

export interface ListEligibleVolunteersInput {
  churchId: ChurchId;
  shiftId: ShiftId;
}

export interface BuildEligibleVolunteerViewInput {
  volunteerId: string;
  volunteerName: string;
  answerState: EligibleVolunteerView['answerState'];
  conflict: EligibleVolunteerView['conflict'];
  lastServedAt?: Instant;
  qualifiedRoleIds: string[];
  ministryAccessLevel: MinistryAccessLevel;
}

export interface QualifiedVolunteerRef {
  id: EligibleVolunteerView['volunteerId'];
  name?: string | null;
}

export interface BuildEligibleForVolunteerInput {
  volunteer: QualifiedVolunteerRef;
  shift: Shift;
  activeAssignments: Assignment[];
  fairnessAssignments: Assignment[];
  assignmentShiftsById: Map<string, Shift>;
  unavailableShiftKeys: Set<string>;
  membershipInfoByVolunteerId: Map<string, VolunteerMembershipInfo>;
  checkStates: Map<string, 'pending' | 'confirmed'>;
  conflictDetails: Map<
    string,
    Omit<NonNullable<EligibleVolunteerView['conflict']>, 'assignmentId'>
  >;
}

export interface SortEligibleVolunteersInput {
  eligible: EligibleVolunteerView[];
  assignments: Assignment[];
}

export interface PhotoUrlsByVolunteerInput {
  volunteersByRole: Map<string, Volunteer[]>;
}

export interface ListEligibleForShiftsInput {
  candidateFacts: CandidateFacts;
  shifts: Shift[];
  requirements: ShiftRequirement[];
  /** Qualified Volunteers per Role id, read once for the whole Cycle. */
  volunteersByRole: Map<string, QualifiedVolunteerRef[]>;
  membershipInfoByVolunteerId: Map<string, VolunteerMembershipInfo>;
  checkStates: Map<string, 'pending' | 'confirmed'>;
}

export interface ListQualifiedVolunteersForShiftInput {
  churchId: ListEligibleVolunteersInput['churchId'];
  participation: MinistryParticipation;
  requirements: ShiftRequirement[];
  tx?: TransactionContext;
}

export interface BuildBuilderEventViewInput {
  eventGroup: EventWithEventTimeBlocks;
  blockRequirements: ShiftRequirement[];
  participation: MinistryParticipation;
  includedEventTimeBlockIds: Set<string>;
  shifts: Shift[];
  requirements: ShiftRequirement[];
  assignments: Assignment[];
  marks: UnavailableShift[];
  eligibleByShift: Map<string, EligibleVolunteerView[]>;
}

export interface RangesOverlapInput {
  startTime: Instant;
  endTime: Instant;
  otherStartTime: Instant;
  otherEndTime: Instant;
}

export interface DbScheduleBuilderReaderDependencies {
  cycleRepository: CycleRepository;
  eventRepository: PlanningEventRepository;
  ministryRepository: MinistryRepository;
  participationRepository: MinistryParticipationRepository;
  roleRepository: RoleRepository;
  shiftRepository: ShiftRepository;
  unitOfWork: UnitOfWork;
  volunteerRepository: VolunteerRepository;
  participationReader: IParticipationReader;
  scheduleChangeReader: IScheduleChangeReader;
  objectStorage: Pick<ObjectStorage, 'publicUrl'>;
}

export interface IScheduleBuilderReader {
  getCycleBuilderData(
    input: GetCycleBuilderDataInput,
  ): Promise<CycleBuilderView>;
  listEligibleVolunteers(
    input: ListEligibleVolunteersInput,
  ): Promise<EligibleVolunteerView[]>;
}
