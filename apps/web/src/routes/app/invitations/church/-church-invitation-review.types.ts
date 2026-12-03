import type { AcceptChurchInvitation200 } from '@/infrastructure/api/churchAPI.schemas';

interface AcceptFailureKinds {
  kind: 'retryable-failure' | 'terminal-failure' | 'identity-mismatch';
}

export type AcceptFailure = Extract<
  AcceptChurchInvitation200,
  AcceptFailureKinds
>;

export interface ReturnTargetInput {
  invitationId: string;
}

export interface ChurchInvitationReviewContentProps {
  invitationId: string;
}
