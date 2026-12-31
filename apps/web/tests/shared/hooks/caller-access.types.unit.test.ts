import { RulesAccess } from '@lunalabs/permissions';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  CallerAccess,
  CallerRecords,
  HeldPermission,
  OwnPermission,
} from '@/shared/hooks/caller-access.types';

describe('the caller access types', () => {
  it('give a record to every permission sent with conditions, and to no other', () => {
    expectTypeOf<keyof CallerRecords>().toEqualTypeOf<HeldPermission>();
  });
});

/** An answer about one record, as the server's `canResend` and its kind are. */
type RecordAnswer = boolean;

// Never run: each line must fail typecheck, or the directive itself does.
export function refusedQuestions(access: CallerAccess): RecordAnswer[] {
  return [
    // An "anywhere" answer used as an answer about one record.
    // @ts-expect-error
    access.heldAnywhere({ permission: 'core:invitations.change' }),
    // A record question without a record.
    // @ts-expect-error
    access.can({ permission: 'core:ministries.change' }),
    // A record question for an own permission.
    access.can({
      // @ts-expect-error
      permission: 'scheduling:own-schedule.view',
      record: { churchId: 'church' },
    }),
    // A permission nobody declares.
    // @ts-expect-error
    Boolean(access.heldAnywhere({ permission: 'core:church-settings.views' })),
  ];
}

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
