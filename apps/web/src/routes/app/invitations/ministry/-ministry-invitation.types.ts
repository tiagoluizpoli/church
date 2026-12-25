import type {
  AcceptMinistryInvitation200,
  DeclineMinistryInvitation200,
  GetMinistryInvitationStatus200,
} from '@/infrastructure/api/churchAPI.schemas';
import type { InvitationRefusal } from '@/shared/utils/invitation-refusal.types';

interface RedeemableKind {
  kind: 'redeemable';
}

export type RedeemableStatus = Extract<
  GetMinistryInvitationStatus200,
  RedeemableKind
>;

/** Accept outcomes the page reports as a failure; the rest move on. */
interface HandledAcceptKinds {
  kind: 'full-success' | 'already-accepted' | 'church-only' | 'offer-changed';
}

interface AcceptedKind {
  kind: 'already-accepted';
}

export type AcceptedStatus = Extract<
  GetMinistryInvitationStatus200,
  AcceptedKind
>;

export type AcceptFailure =
  | Exclude<AcceptMinistryInvitation200, HandledAcceptKinds>
  | InvitationRefusal;

export type ReviewedMinistry = RedeemableStatus['ministries'][number];

interface DeclinedKind {
  kind: 'declined';
}

export type DeclineFailure =
  | Exclude<DeclineMinistryInvitation200, DeclinedKind>
  | InvitationRefusal;

export interface AcceptFailureDescription {
  title: string;
  description: string;
  canRetry: boolean;
}

export interface DescribeAcceptFailureInput {
  outcome: AcceptFailure;
}

export interface DescribeDeclineFailureInput {
  outcome: DeclineFailure;
}

export interface ReturnTargetInput {
  invitationId: string;
}

export interface MinistryInvitationContentProps {
  invitationId: string;
}

export interface ReviewedMinistryGrantProps {
  ministry: ReviewedMinistry;
}

export interface RedeemableInvitationCardProps {
  status: RedeemableStatus;
  /** The last acceptance was refused because the offer changed after review. */
  offerChanged: boolean;
  confirmingDecline: boolean;
  isAccepting: boolean;
  isDeclining: boolean;
  acceptOutcome: AcceptFailure | null;
  declineOutcome: DeclineFailure | null;
  onAccept: () => void;
  onRequestDecline: () => void;
  onCancelDecline: () => void;
  onConfirmDecline: () => void;
  /** The accept or decline request failed outright: nothing changed (#1578). */
  requestError: unknown;
}

export interface AcceptedInvitationReviewProps {
  status: AcceptedStatus;
  isContinuing: boolean;
  onContinue: () => void;
}
