import type { ResolveInvitationEmailInput } from './resolve-invitation-email.types';

/**
 * The address a Ministry Invitation is for: its invitee's, or its Church
 * Invitation's for a chained one. An Account deletion cancels the
 * invitations sent to the person and then empties their link and address
 * (spec #1545, section 5), so a cancelled one may have neither: it resolves
 * to the empty string, which matches no User, and its reads answer as for
 * any cancelled invitation.
 */
export function resolveInvitationEmail({
  inviteeEmail,
  churchInvitationEmail,
}: ResolveInvitationEmailInput): string {
  return inviteeEmail ?? churchInvitationEmail ?? '';
}
