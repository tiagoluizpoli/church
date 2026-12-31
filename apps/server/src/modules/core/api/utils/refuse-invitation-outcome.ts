import type {
  InvitationOutcome,
  RefusedInvitationOutcome,
  RefuseInvitationOutcomeInput,
} from './refuse-invitation-outcome.types';
import { refuse } from '@/shared/api/utils/refuse';

/** The invitation is for somebody else, or cannot be used (any more). */
export function isRefusedInvitationOutcome(
  outcome: InvitationOutcome,
): outcome is RefusedInvitationOutcome {
  return (
    outcome.kind === 'identity-mismatch' ||
    outcome.reason === 'INVITATION_UNAVAILABLE'
  );
}

/**
 * Answers 403 to somebody the invitation is not for and 404 to one that
 * cannot be used. Sent, not thrown: a thrown refusal becomes a 401 when the
 * account went meanwhile, and that person is told about the invitation.
 */
export function refuseInvitationOutcome({
  reply,
  request,
  outcome,
}: RefuseInvitationOutcomeInput) {
  return refuse({
    reply,
    request,
    code:
      outcome.kind === 'identity-mismatch'
        ? 'FORBIDDEN'
        : 'INVITATION_UNAVAILABLE',
  });
}
