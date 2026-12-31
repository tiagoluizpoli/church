import { permissionCatalog } from '@/main/di/permission-catalog';
import type { ChurchPermissionQuestion } from '@/main/di/permission-catalog.types';
import { AuthorityService } from '@/modules/core/domain/authority/authority-service';
import type { AuthorityActor } from '@/modules/core/domain/authority/types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

const accessOf = (
  actor: Pick<AuthorityActor, 'activeChurchId' | 'ministryMemberships'> & {
    accessRoles: string[];
  },
) => {
  const { activeChurchId, accessRoles, ministryMemberships } = actor;
  return AuthorityService.accessOf<ChurchPermissionQuestion>({
    catalog: permissionCatalog,
    actor: {
      userId: UserId.from('list-caller'),
      volunteerId: VolunteerId.from('44444444-4444-4444-8444-4444444444aa'),
      activeChurchId,
      churchMembership: churchMembershipFact({
        churchId: activeChurchId,
        memberId: 'member_1',
        accessRoles,
        modulesOn: ['scheduling'],
      }),
      ministryMemberships,
    },
  });
};

interface AdminAccessInput {
  churchId: ChurchId;
}

/** What an admin may do, by the gatekeeper's own rules. */
export const adminAccess = ({ churchId }: AdminAccessInput) =>
  accessOf({
    activeChurchId: churchId,
    accessRoles: ['admin'],
    ministryMemberships: [],
  });

interface LeaderAccessInput extends AdminAccessInput {
  /** None is a Church Member who leads nothing. */
  ministryIds: MinistryId[];
}

/** What a leader of exactly these Ministries may do. */
export const leaderAccess = ({ churchId, ministryIds }: LeaderAccessInput) =>
  accessOf({
    activeChurchId: churchId,
    accessRoles: [],
    ministryMemberships: ministryIds.map((ministryId) => ({
      churchId,
      ministryId,
      ministryName: ministryId,
      accessLevel: 'leader' as const,
      qualifiedRoleIds: [],
    })),
  });

/** Every Schedule of the Church, as an admin lists them. */
export const schedulesOfAdmin = (input: AdminAccessInput) => ({
  access: adminAccess(input),
  permission: 'scheduling:schedules.view' as const,
});
