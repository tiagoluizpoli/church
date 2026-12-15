import { beforeEach, expect, it, vi } from 'vitest';
import { DbAuthorityManager } from '@/application/db-authority-manager';
import { DbSchedulingAuthority } from '@/application/db-scheduling-authority';
import type { AuthorityActor } from '@/domain/authority/types';
import type {
  ChurchId,
  MinistryId,
  MinistryParticipationId,
  ShiftId,
  UserId,
} from '@/domain/branded-ids';

const churchId = 'chu_home' as ChurchId;
const ministryId = 'min_worship' as MinistryId;
const userId = 'usr_1' as UserId;

function memberActor(): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId: churchId,
    churchMembership: { churchId, accessLevel: 'member' },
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
    schedulingAuthority.decideManageParticipation({
      churchId,
      userId,
      participationId: 'part_missing' as MinistryParticipationId,
    }),
  ).resolves.toEqual({ allowed: false, reason: 'RESOURCE_NOT_FOUND' });
  ministryRepository.resolveShiftMinistry.mockResolvedValueOnce(ministryId);
  await expect(
    schedulingAuthority.decideManageShift({
      churchId,
      userId,
      shiftId: 'shift_hidden' as ShiftId,
    }),
  ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
});
