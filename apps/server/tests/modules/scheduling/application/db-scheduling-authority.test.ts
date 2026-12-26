import { beforeEach, expect, it, vi } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import type { AuthorityActor } from '@/modules/core/domain/authority/types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DbSchedulingAuthority } from '@/modules/scheduling/application/db-scheduling-authority';
import type { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

const churchId = 'chu_home' as ChurchId;
const ministryId = 'min_worship' as MinistryId;
const userId = 'usr_1' as UserId;

function memberActor(): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId: churchId,
    churchMembership: churchMembershipFact({
      churchId,
      memberId: 'member_1',
      accessRoles: [],
      modulesOn: ['scheduling'],
    }),
    ministryMemberships: [],
  };
}

const actorRepository = { resolveActor: vi.fn() };
const ministryRepository = {
  resolveParticipationMinistry: vi.fn(),
  resolveShiftMinistry: vi.fn(),
};

function createSchedulingAuthority(): DbSchedulingAuthority {
  return new DbSchedulingAuthority({
    ministryRepository,
    authorityManager: new DbAuthorityManager({
      permissionCatalog,
      actorRepository: actorRepository as never,
      scopeRepository: {} as never,
      ministryRepository: {} as never,
    }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

it('conceals a missing Participation and a hidden Shift through object decisions', async () => {
  const schedulingAuthority = createSchedulingAuthority();
  actorRepository.resolveActor.mockResolvedValue(memberActor());
  ministryRepository.resolveParticipationMinistry.mockResolvedValueOnce(null);
  await expect(
    schedulingAuthority.decideParticipationPermission({
      churchId,
      userId,
      permission: 'scheduling:schedules.change',
      participationId: 'part_missing' as MinistryParticipationId,
    }),
  ).resolves.toEqual({ allowed: false, reason: 'RESOURCE_NOT_FOUND' });
  ministryRepository.resolveShiftMinistry.mockResolvedValueOnce(ministryId);
  await expect(
    schedulingAuthority.decideShiftPermission({
      churchId,
      userId,
      permission: 'scheduling:schedules.view',
      shiftId: 'shift_hidden' as ShiftId,
    }),
  ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
});

it('is refused even to an admin by a gatekeeper that knows only Core', async () => {
  const coreAlone = new DbAuthorityManager({
    actorRepository: actorRepository as never,
    scopeRepository: {} as never,
    ministryRepository: {} as never,
  });
  const schedulingAuthority = new DbSchedulingAuthority({
    ministryRepository,
    // @ts-expect-error: it can't be asked Scheduling's permissions.
    authorityManager: coreAlone,
  });
  actorRepository.resolveActor.mockResolvedValue({
    ...memberActor(),
    churchMembership: churchMembershipFact({
      churchId,
      memberId: 'member_1',
      accessRoles: ['admin'],
      modulesOn: ['scheduling'],
    }),
  });
  ministryRepository.resolveShiftMinistry.mockResolvedValue(ministryId);
  const input = {
    churchId,
    userId,
    permission: 'scheduling:schedules.view',
    shiftId: 'shift_1' as ShiftId,
  } as const;

  await expect(
    schedulingAuthority.decideShiftPermission(input),
  ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
  await expect(
    createSchedulingAuthority().decideShiftPermission(input),
  ).resolves.toEqual({ allowed: true });
});
