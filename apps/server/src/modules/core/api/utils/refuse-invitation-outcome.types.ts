import type {
  IdentityMismatchStatus,
  InvitationUnavailableFailure,
} from '../../domain/contracts/application/redemption-manager';
import type { RefuseInput } from '@/shared/api/utils/refuse.types';

/** The outcomes a route answers as a refusal instead of a 200. */
export type RefusedInvitationOutcome =
  | IdentityMismatchStatus
  | InvitationUnavailableFailure;

export interface InvitationOutcome {
  kind: string;
  reason?: string;
}

export interface RefuseInvitationOutcomeInput
  extends Pick<RefuseInput, 'reply' | 'request'> {
  outcome: RefusedInvitationOutcome;
}
