import { permissionCatalog } from '@/main/di/permission-catalog';
import type { ChurchPermissionQuestion } from '@/main/di/permission-catalog.types';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import type { AuthorityActor } from '@/modules/core/domain/authority/types';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

/**
 * The real gatekeeper over the caller Active Church resolution put on the
 * request. It has nothing to read another caller from, so one it can't use fails.
 */
export function createRequestAuthorityGuard(): AuthorityGuard<ChurchPermissionQuestion> {
  return new AuthorityGuard({
    manager: new DbAuthorityManager({
      permissionCatalog,
      actorRepository: {} as never,
      scopeRepository: {} as never,
      ministryRepository: {} as never,
    }),
  });
}

/** A Church Member who serves in one Ministry. */
export function servingActor({
  churchId,
  userId,
  volunteerId,
}: Pick<AuthorityActor, 'userId' | 'volunteerId'> & {
  churchId: AuthorityActor['activeChurchId'];
}): AuthorityActor {
  return {
    userId,
    volunteerId,
    activeChurchId: churchId,
    churchMembership: churchMembershipFact({
      churchId,
      memberId: 'member_1',
      accessRoles: [],
      modulesOn: ['scheduling'],
    }),
    ministryMemberships: [
      {
        churchId,
        ministryId: MinistryId.from('served-ministry'),
        accessLevel: 'volunteer',
        qualifiedRoleIds: [],
      },
    ],
  };
}
