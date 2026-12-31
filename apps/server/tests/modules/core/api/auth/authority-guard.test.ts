import { describe, expect, it, vi } from 'vitest';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

const manager = {
  resolveCallerCapabilities: vi.fn(),
  decidePermission: vi.fn(),
  decidePermissionAnywhere: vi.fn(),
  decideMinistryPermission: vi.fn(),
  resolveAccess: vi.fn(),
};

function createGuard(): AuthorityGuard {
  return new AuthorityGuard({ manager: manager as never });
}

describe('AuthorityGuard', () => {
  it('delegates every method to IAuthorityManager', () => {
    const guard = createGuard();
    const input = { churchId: 'chu_1', userId: 'usr_1' } as never;

    guard.resolveCallerCapabilities(input);
    guard.decidePermission(input);
    guard.decidePermissionAnywhere(input);
    guard.decideMinistryPermission(input);
    guard.resolveAccess(input);

    expect(manager.resolveCallerCapabilities).toHaveBeenCalledWith(input);
    expect(manager.decidePermission).toHaveBeenCalledWith(input);
    expect(manager.decidePermissionAnywhere).toHaveBeenCalledWith(input);
    expect(manager.decideMinistryPermission).toHaveBeenCalledWith(input);
    expect(manager.resolveAccess).toHaveBeenCalledWith(input);
  });
});

it('exposes the gatekeeper object decision through the controller guard', async () => {
  const churchId = ChurchId.from('11111111-1111-4111-8111-111111111111');
  const userId = UserId.from('guard-user');
  const ownerVolunteerId = VolunteerId.from(
    '33333333-3333-4333-8333-333333333333',
  );
  const realManager = new DbAuthorityManager({
    actorRepository: {
      resolveActor: async () => ({
        userId,
        activeChurchId: churchId,
        volunteerId: null,
        churchMembership: churchMembershipFact({
          churchId,
          memberId: 'member_1',
          accessRoles: ['admin'],
          modulesOn: ['scheduling'],
        }),
        ministryMemberships: [],
      }),
    },
    scopeRepository: {} as never,
    ministryRepository: {} as never,
  });
  const guard = new AuthorityGuard({ manager: realManager });
  await expect(
    guard.decidePermission({
      churchId,
      userId,
      question: {
        permission: 'core:own-dashboard.view',
        record: { churchId, volunteerId: ownerVolunteerId },
      },
      scope: 'object',
    }),
  ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
});
