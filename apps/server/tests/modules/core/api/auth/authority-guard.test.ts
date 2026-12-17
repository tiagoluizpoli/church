import { describe, expect, it, vi } from 'vitest';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

const manager = {
  decideAuthority: vi.fn(),
  decideManageAnyMinistry: vi.fn(),
  decideManageMinistry: vi.fn(),
  resolveCallerCapabilities: vi.fn(),
  canManageChurch: vi.fn(),
  decidePermission: vi.fn(),
  decidePermissionAnywhere: vi.fn(),
  decideMinistryPermission: vi.fn(),
  resolveReach: vi.fn(),
};

function createGuard(): AuthorityGuard {
  return new AuthorityGuard({ manager: manager as never });
}

describe('AuthorityGuard', () => {
  it('delegates every method to IAuthorityManager', () => {
    const guard = createGuard();
    const input = { churchId: 'chu_1', userId: 'usr_1' } as never;

    guard.decideAuthority(input);
    guard.decideManageAnyMinistry(input);
    guard.decideManageMinistry(input);
    guard.resolveCallerCapabilities(input);
    guard.canManageChurch(input);
    guard.decidePermission(input);
    guard.decidePermissionAnywhere(input);
    guard.decideMinistryPermission(input);
    guard.resolveReach(input);

    expect(manager.decideAuthority).toHaveBeenCalledWith(input);
    expect(manager.decideManageAnyMinistry).toHaveBeenCalledWith(input);
    expect(manager.decideManageMinistry).toHaveBeenCalledWith(input);
    expect(manager.resolveCallerCapabilities).toHaveBeenCalledWith(input);
    expect(manager.canManageChurch).toHaveBeenCalledWith(input);
    expect(manager.decidePermission).toHaveBeenCalledWith(input);
    expect(manager.decidePermissionAnywhere).toHaveBeenCalledWith(input);
    expect(manager.decideMinistryPermission).toHaveBeenCalledWith(input);
    expect(manager.resolveReach).toHaveBeenCalledWith(input);
  });
});

it('exposes the gatekeeper object decision through the controller guard', async () => {
  const churchId = ChurchId.from('11111111-1111-4111-8111-111111111111');
  const userId = UserId.from('guard-user');
  const ministryId = MinistryId.from('22222222-2222-4222-8222-222222222222');
  const ownerVolunteerId = VolunteerId.from(
    '33333333-3333-4333-8333-333333333333',
  );
  const realManager = new DbAuthorityManager({
    actorRepository: {
      resolveActor: async () => ({
        userId,
        activeChurchId: churchId,
        volunteerId: null,
        churchMembership: { churchId, accessLevel: 'admin' },
        ministryMemberships: [],
      }),
    },
    scopeRepository: {} as never,
    ministryRepository: {} as never,
  });
  const guard = new AuthorityGuard({ manager: realManager });
  await expect(
    guard.decideAuthority({
      churchId,
      userId,
      action: 'participate',
      resource: { type: 'ministry', churchId, ministryId, ownerVolunteerId },
      scope: 'object',
    }),
  ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
});
