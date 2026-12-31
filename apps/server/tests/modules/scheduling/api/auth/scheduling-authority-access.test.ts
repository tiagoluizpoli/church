import { describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { createOwnPermissionHook } from '@/modules/scheduling/api/auth/scheduling-authority-access';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';
import {
  createRequestAuthorityGuard,
  servingActor,
} from '@/tests/test-support/request-authority';

const churchId = ChurchId.from('home');
const userId = UserId.from('ana-user');
const volunteerId = VolunteerId.from('ana');
const serving = servingActor({ churchId, userId, volunteerId });

const requestOf = (overrides: object = {}) =>
  ({
    churchId,
    userId,
    volunteerId,
    actor: serving,
    routeOptions: {
      config: { ownPermission: 'scheduling:own-schedule.view' },
    },
    ...overrides,
  }) as never;

describe('createOwnPermissionHook', () => {
  const hook = createOwnPermissionHook({
    authorityGuard: createRequestAuthorityGuard(),
  });

  it('admits a caller who serves', async () => {
    await expect(hook(requestOf())).resolves.toBeUndefined();
  });

  it.each([
    [
      'an admin with no Volunteer profile',
      {
        volunteerId: undefined,
        actor: {
          ...serving,
          volunteerId: null,
          churchMembership: churchMembershipFact({
            churchId,
            memberId: 'member_1',
            accessRoles: ['admin'],
            modulesOn: ['scheduling'],
          }),
          ministryMemberships: [],
        },
      },
    ],
    [
      'a leftover profile with no active Ministry Membership',
      { actor: { ...serving, ministryMemberships: [] } },
    ],
    ['a route that names no permission', { routeOptions: { config: {} } }],
  ])('refuses %s as 403', async (_name, overrides) => {
    await expect(hook(requestOf(overrides))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
