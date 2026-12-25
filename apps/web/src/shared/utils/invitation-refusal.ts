import type {
  InvitationRefusal,
  InvitationRefusalInput,
} from '@/shared/utils/invitation-refusal.types';
import { requestErrorCode } from '@/shared/utils/request-error-message';

/**
 * Reads "not for you" (403) and "no longer available" (404) as outcomes the
 * invitation screens show in place; any other error is thrown on.
 */
export function invitationRefusalOf({
  error,
}: InvitationRefusalInput): InvitationRefusal {
  const code = requestErrorCode({ error });
  if (code === 'FORBIDDEN') return { kind: 'identity-mismatch' };
  if (code === 'INVITATION_UNAVAILABLE') {
    return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
  }
  throw error;
}
