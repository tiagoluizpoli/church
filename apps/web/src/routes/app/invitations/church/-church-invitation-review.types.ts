import type { AcceptChurchInvitation200 } from '@/infrastructure/api/churchAPI.schemas';
import type { InvitationRefusal } from '@/shared/utils/invitation-refusal.types';

interface AcceptFailureKinds {
  kind: 'retryable-failure' | 'terminal-failure';
}

export type AcceptFailure =
  | Extract<AcceptChurchInvitation200, AcceptFailureKinds>
  | Extract<InvitationRefusal, AcceptFailureKinds>;

export interface ReturnTargetInput {
  invitationId: string;
}

export interface ChurchInvitationReviewContentProps {
  invitationId: string;
}
