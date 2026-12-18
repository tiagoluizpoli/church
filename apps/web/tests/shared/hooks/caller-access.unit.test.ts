import { RulesAccess } from '@lunalabs/permissions';
import { describe, expect, it } from 'vitest';
import type {
  CallerRecords,
  OwnPermission,
} from '@/shared/hooks/caller-access.types';

const churchId = 'church-1';
const ministryId = 'ministry-1';
const callerId = 'user-leader';
const permission = 'core:ministry-members.change';

/** A Ministry Leader's conditions for this permission, as the server sends them. */
const leaderRules = {
  version: 1,
  scopeId: churchId,
  held: [
    {
      permission,
      conditions: [
        {
          churchId,
          ministryId,
          ministryAccessLevel: 'volunteer',
          operation: { in: ['add', 'editRoles', 'endMembership'] },
        },
        {
          churchId,
          ministryId,
          subjectUserId: callerId,
          operation: 'editRoles',
        },
      ],
    },
  ],
  own: [],
};

const adminRules = {
  version: 1,
  scopeId: churchId,
  held: [{ permission, conditions: [{ churchId }] }],
  own: [],
};

const read = (rules: unknown) =>
  new RulesAccess<CallerRecords, OwnPermission>({ rules, scopeId: churchId });

describe('a Ministry Membership asked about without the person', () => {
  it('answers no where a condition names the person', () => {
    const leader = read(leaderRules);
    const editLeaderRoles = {
      churchId,
      ministryId,
      ministryAccessLevel: 'leader',
      operation: 'editRoles',
    } as const;

    expect(
      leader.can({
        permission,
        record: { ...editLeaderRoles, subjectUserId: callerId },
      }),
    ).toBe(true);
    expect(leader.can({ permission, record: editLeaderRoles })).toBe(false);
  });

  it('lets an Admin add at leader level, in a Ministry or none chosen yet', () => {
    const askAddAsLeader = (access: ReturnType<typeof read>) =>
      [ministryId, null].map((chosen) =>
        access.can({
          permission,
          record: {
            churchId,
            ministryId: chosen,
            ministryAccessLevel: 'leader',
            operation: 'add',
          },
        }),
      );

    expect(askAddAsLeader(read(adminRules))).toEqual([true, true]);
    expect(askAddAsLeader(read(leaderRules))).toEqual([false, false]);
  });
});
