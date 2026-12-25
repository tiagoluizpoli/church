/** The refusals the invitation screens explain in place, as outcomes. */
export type InvitationRefusal =
  | { kind: 'identity-mismatch' }
  | { kind: 'terminal-failure'; reason: 'INVITATION_UNAVAILABLE' };

export interface InvitationRefusalInput {
  error: unknown;
}
