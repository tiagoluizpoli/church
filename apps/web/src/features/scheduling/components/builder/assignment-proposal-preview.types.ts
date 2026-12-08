import type { MutableRefObject } from 'react';
import type { CycleBuilderData } from '../../hooks/use-cycle-builder';
import type {
  GetAssignmentProposal200,
  GetAssignmentProposal200AdditionsItem,
} from '@/infrastructure/api/churchAPI.schemas';

export type AssignmentProposal = GetAssignmentProposal200;

export type Addition = GetAssignmentProposal200AdditionsItem;

/** `unknown`: the request failed without an answer, so it may have committed. */
export type ProposalApplyState =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'unknown' }
  | { status: 'refused'; message: string };

/** The reviewed proposal and the picks left out of it. */
export interface ProposalSelection {
  proposal: AssignmentProposal;
  excluded: Addition[];
}

export interface AssignmentProposalPreviewProps {
  data: CycleBuilderData;
  proposal: AssignmentProposal;
  applyState: ProposalApplyState;
  /** Keys of the picks left out (`proposalAdditionKey`): the review starts
   * from it and keeps it current, without re-rendering its owner. */
  exclusions: MutableRefObject<ReadonlySet<string>>;
  onApply: (selection: ProposalSelection) => void;
  onReviewNew: () => void;
  onDiscard: () => void;
}

export interface ApplyActionProps {
  proposal: AssignmentProposal;
  excluded: Addition[];
  applyState: ProposalApplyState;
  onApply: (selection: ProposalSelection) => void;
  onReviewNew: () => void;
}

export interface EmptyReasonInput {
  emptyReason: AssignmentProposal['emptyReason'];
}

export interface VolunteerGroupsInput {
  additions: readonly Addition[];
}

export interface RecapButtonProps {
  onClick: () => void;
  children: string;
}

export interface ProposalLoadingProps {
  onCancel: () => void;
}
