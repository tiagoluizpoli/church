import type {
  CycleBuilderCellSelectInput,
  MoveAssignmentInput,
} from '../components/builder/board/cycle-builder-cell';
import type { FailedAssignmentWrite } from '../components/builder/board/cycle-builder-cell-parts';
import type { CycleBuilderData } from './use-cycle-builder';
import type { CreateParticipationAssignment201 } from '@/infrastructure/api/churchAPI.schemas';
import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

/** What the board reads from an assign's answer. */
export type CreateAssignmentAnswer = Pick<
  CreateParticipationAssignment201,
  'warnings'
>;

export interface CreateAssignmentBody {
  volunteerId: string;
  shiftRequirementId: string;
}

export interface CreateAssignmentInput {
  shiftId: string;
  body: CreateAssignmentBody;
}

export interface ReassignAssignmentBody {
  volunteerId: string;
}

export interface ReassignAssignmentInput {
  assignmentId: string;
  body: ReassignAssignmentBody;
}

export interface MoveMutationInput {
  assignmentId: string;
  body: { shiftRequirementId: string };
}

export interface CycleBuilderMutations {
  moveAssignment?: {
    isPending: boolean;
    mutateAsync: (input: MoveMutationInput) => Promise<unknown>;
  };
  createAssignment: {
    isPending: boolean;
    mutateAsync: (
      input: CreateAssignmentInput,
    ) => Promise<CreateAssignmentAnswer>;
  };
  deleteAssignment: {
    isPending: boolean;
    mutateAsync: (assignmentId: string) => Promise<unknown>;
  };
  reassignAssignment: {
    isPending: boolean;
    mutateAsync: (input: ReassignAssignmentInput) => Promise<unknown>;
  };
}

export interface UnavailableState {
  input: CycleBuilderCellSelectInput;
  volunteerName: string;
  volunteerMembership?: AssigneeMembership;
}

export interface UseCycleBuilderActionsInput extends CycleBuilderMutations {
  data: CycleBuilderData;
  onAssignmentApplied?: () => void;
}

export interface FailedWriteEntry {
  failedWrite: FailedAssignmentWrite;
  input: CycleBuilderCellSelectInput;
  move?: MoveAssignmentInput;
}

export interface ApplyAssignmentInput {
  input: CycleBuilderCellSelectInput;
  mode?: 'create' | 'reassign';
}

export interface RemoveAssignmentInput {
  assignmentId: string;
  volunteerName: string;
}

export interface ReportInput {
  message: string;
  tone: 'success' | 'error' | 'warning';
}

export interface WrapUpMessageInput {
  answer: CreateAssignmentAnswer;
  volunteerName: string;
  timeZone: string;
}
