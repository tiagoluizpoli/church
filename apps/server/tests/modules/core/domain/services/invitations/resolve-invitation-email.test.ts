import { describe, expect, it } from 'vitest';
import { resolveInvitationEmail } from '@/modules/core/domain/services/invitations/resolve-invitation-email';

describe('resolveInvitationEmail', () => {
  it('resolves the existing-member email when only inviteeEmail is set', () => {
    const email = resolveInvitationEmail({
      inviteeEmail: 'member@example.test',
      churchInvitationEmail: null,
    });

    expect(email).toBe('member@example.test');
  });

  it('resolves the chained-invitation email when only churchInvitationEmail is set', () => {
    const email = resolveInvitationEmail({
      inviteeEmail: null,
      churchInvitationEmail: 'outsider@example.test',
    });

    expect(email).toBe('outsider@example.test');
  });

  it('resolves to the empty string, matching no User, once an Account deletion emptied both', () => {
    const email = resolveInvitationEmail({
      inviteeEmail: null,
      churchInvitationEmail: null,
    });

    expect(email).toBe('');
  });
});
