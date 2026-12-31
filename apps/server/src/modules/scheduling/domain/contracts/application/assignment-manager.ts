import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { ShiftRequirementId } from '../../branded-ids/shift-requirement-id';
import type { ConflictIssue } from '../../conflict/types';
import type { Assignment } from '../../entities/assignment';
import type { AssignmentAudit } from '../../entities/assignment-audit';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type {
  IAssignmentFactsReader,
  IAssignmentLifecycle,
} from './assignment-lifecycle';
import type { ISchedulePublishedNotices } from './schedule-published-notices';
import type { ISwapRequestCoverNotices } from './swap-request-cover-notices';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface CreateParticipationAssignmentInput {
  churchId: ChurchId;
  shiftId: ShiftId;
  volunteerId: VolunteerId;
  actorId: UserId;
  shiftRequirementId: ShiftRequirementId;
}

export interface CreateParticipationAssignmentResult {
  assignment: Assignment;
  warnings: ConflictIssue[];
}

export interface ReassignParticipationAssignmentInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  volunteerId: VolunteerId;
  actorId: UserId;
}

export interface MoveParticipationAssignmentInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  shiftRequirementId: ShiftRequirementId;
  actorId: UserId;
}

export interface GetAssignmentInput {
  assignmentId: AssignmentId;
  churchId: ChurchId;
}

export interface DeleteAssignmentInput {
  assignmentId: AssignmentId;
  churchId: ChurchId;
  actorId: UserId;
}

export interface ListCycleAuditLogInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
}

export interface IAssignmentManager {
  getAssignment(input: GetAssignmentInput): Promise<Assignment>;
  createParticipationAssignment(
    input: CreateParticipationAssignmentInput,
  ): Promise<CreateParticipationAssignmentResult>;
  reassignParticipationAssignment(
    input: ReassignParticipationAssignmentInput,
  ): Promise<CreateParticipationAssignmentResult>;
  moveParticipationAssignment(
    input: MoveParticipationAssignmentInput,
  ): Promise<CreateParticipationAssignmentResult>;
  deleteAssignment(input: DeleteAssignmentInput): Promise<void>;
  listAuditLogForCycle(
    input: ListCycleAuditLogInput,
  ): Promise<AssignmentAudit[]>;
}

export interface CreateParticipationAssignmentTransactionInput {
  input: CreateParticipationAssignmentInput;
  tx: TransactionContext;
  participation: MinistryParticipation;
  /** The Assignment a reassignment replaces; it does not take a place. */
  replacingId?: Assignment['id'];
}

export interface DbAssignmentManagerDependencies {
  assignmentRepo: AssignmentRepository;
  auditRepo: AssignmentAuditRepository;
  shiftRepository: ShiftRepository;
  participationRepository: MinistryParticipationRepository;
  cycleRepository: CycleRepository;
  assignmentLifecycle: IAssignmentLifecycle;
  assignmentFactsReader: IAssignmentFactsReader;
  /** Tells people at once when a board edit covers an open Swap request. */
  swapRequestCoverNotices: ISwapRequestCoverNotices;
  /** Tells a Volunteer never told about a published Schedule of their first Assignment. */
  schedulePublishedNotices: ISchedulePublishedNotices;
  unitOfWork: UnitOfWork;
}
