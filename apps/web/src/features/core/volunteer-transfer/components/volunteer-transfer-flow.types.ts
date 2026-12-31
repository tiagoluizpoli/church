import type {
  ConfirmVolunteerTransfer200,
  GetVolunteerTransferPreview200,
} from '@/infrastructure/api/churchAPI.schemas';
import type { InvitationRefusal } from '@/shared/utils/invitation-refusal.types';

export type ReviewablePreview = Extract<
  GetVolunteerTransferPreview200,
  { kind: 'reviewable' }
>;

export type Step = 'split' | 'review' | 'confirm';

export interface VolunteerTransferFlowProps {
  invitationId: string;
  /** The Church whose active Volunteer profile blocked the Ministry grant. */
  sourceChurchName: string;
  /** The Church the invitation belongs to — now the redeemer's Active Church. */
  destinationChurchName: string;
  /** "Continue as a member" — leave the split without transferring. */
  onContinueAsMember: () => void;
  /** Called once the transfer commits (or a replay reports it already did). */
  onTransferred: () => void | Promise<void>;
}

export interface SplitResultPanelProps {
  sourceChurchName: string;
  destinationChurchName: string;
  onMove: () => void;
  onContinueAsMember: () => void;
}

export interface TransferReviewProps {
  invitationId: string;
  onBack: () => void;
  onContinue: () => void;
}

export interface AffectedMembershipsListProps {
  memberships: ReviewablePreview['endedMemberships'];
}

export interface WithdrawnAssignmentsListProps {
  assignments: ReviewablePreview['withdrawnAssignments'];
  /** The former Church's zone: the Shifts are that Church's. */
  timeZone: string;
}

export interface TransferConfirmProps {
  invitationId: string;
  destinationChurchName: string;
  idempotencyKey: string;
  onBack: () => void;
  onTransferred: () => void | Promise<void>;
}

export interface DescribeConfirmErrorInput {
  outcome: ConfirmVolunteerTransfer200 | InvitationRefusal | undefined;
}
