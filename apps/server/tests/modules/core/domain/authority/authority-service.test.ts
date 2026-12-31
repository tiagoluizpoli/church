import { describe, expect, it } from 'vitest';
import { AuthorityService } from '@/modules/core/domain/authority/authority-service';
import type {
  AuthorityActor,
  AuthorityDecision,
  ChurchMembershipFact,
  DecidePermissionInput,
  MinistryMembershipFact,
} from '@/modules/core/domain/authority/types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { MinistryMembershipOperation } from '@/modules/core/domain/contracts/application/authority-manager';
import type {
  CorePermissionQuestion,
  InvitationChangeRecord,
} from '@/modules/core/domain/permissions/core-access';
import { corePermissionCatalog } from '@/modules/core/domain/permissions/core-permission-catalog';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const churchId = 'chu_home' as ChurchId;
const otherChurchId = 'chu_other' as ChurchId;
const ministryId = 'min_worship' as MinistryId;
const otherMinistryId = 'min_kids' as MinistryId;
const userId = 'usr_1' as UserId;
const volunteerId = 'vol_1' as VolunteerId;
const otherVolunteerId = 'vol_2' as VolunteerId;

interface BuildChurchMembershipInput {
  accessLevel: 'admin' | 'member';
  membershipChurchId?: ChurchId;
}

function churchMembership({
  accessLevel,
  membershipChurchId = churchId,
}: BuildChurchMembershipInput): ChurchMembershipFact {
  return churchMembershipFact({
    churchId: membershipChurchId,
    memberId: 'member_1',
    accessRoles: accessLevel === 'admin' ? ['admin'] : [],
    modulesOn: ['scheduling'],
  });
}

function ministryMembership(
  overrides: Partial<MinistryMembershipFact> = {},
): MinistryMembershipFact {
  return {
    churchId,
    ministryId,
    accessLevel: 'volunteer',
    qualifiedRoleIds: [],
    ...overrides,
  };
}

function actor(overrides: Partial<AuthorityActor> = {}): AuthorityActor {
  return {
    userId,
    volunteerId,
    activeChurchId: churchId,
    churchMembership: churchMembership({ accessLevel: 'member' }),
    ministryMemberships: [],
    ...overrides,
  };
}

/** Management of the whole Church, of one Ministry, and a Volunteer's own record. */
const manageChurch: CorePermissionQuestion = {
  permission: 'core:calendar.change',
  record: { churchId },
};
const manageMinistry: CorePermissionQuestion = {
  permission: 'core:ministry-structure.change',
  record: { churchId, ministryId },
};
const participate = (
  ownerVolunteerId: VolunteerId,
): CorePermissionQuestion => ({
  permission: 'core:own-dashboard.view',
  record: { churchId, volunteerId: ownerVolunteerId },
});

/** A catalog question, refused as today unless the caller says otherwise. */
function ask(input: Omit<DecidePermissionInput, 'catalog'>): AuthorityDecision {
  return AuthorityService.decide({ catalog: corePermissionCatalog, ...input });
}

function allowed(decision: AuthorityDecision): boolean {
  return decision.allowed;
}

function denyReason(decision: AuthorityDecision): string | undefined {
  return decision.allowed ? undefined : decision.reason;
}

// ---------------------------------------------------------------------------
// Global scope-data integrity — missing / stale / cross-Church / conflicting
// ---------------------------------------------------------------------------

describe('AuthorityService — scope-data integrity', () => {
  it.each([
    {
      reason: 'NO_CHURCH_MEMBERSHIP',
      name: 'the actor has no Church Membership',
      facts: { churchMembership: null },
      question: manageChurch,
    },
    {
      reason: 'STALE_CHURCH_MEMBERSHIP',
      name: 'the Church Membership belongs to a different Church than the Active Church',
      facts: {
        churchMembership: churchMembership({
          accessLevel: 'admin',
          membershipChurchId: otherChurchId,
        }),
      },
      question: manageChurch,
    },
    {
      reason: 'CROSS_CHURCH_RESOURCE',
      name: 'the record belongs to a different Church than the Active Church',
      facts: {},
      question: {
        permission: 'core:calendar.change',
        record: { churchId: otherChurchId },
      },
    },
    {
      reason: 'CONFLICTING_SCOPE',
      name: 'a Ministry Membership fact carries a different churchId than the Active Church',
      facts: {
        ministryMemberships: [
          ministryMembership({
            churchId: otherChurchId,
            accessLevel: 'leader',
          }),
        ],
      },
      question: manageMinistry,
    },
    {
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
      name: 'the own record’s Volunteer has no active Ministry Membership',
      facts: { ministryMemberships: [] },
      question: participate(volunteerId),
    },
  ] as const)('denies with $reason when $name', ({
    reason,
    facts,
    question,
  }) => {
    const overrides = facts as Partial<AuthorityActor>;
    expect(ask({ actor: actor(overrides), question })).toEqual({
      allowed: false,
      reason,
    });
  });
});

// ---------------------------------------------------------------------------
// Managing and participating
// ---------------------------------------------------------------------------

describe('AuthorityService — managing and participating', () => {
  const admin = churchMembership({ accessLevel: 'admin' });
  const member = churchMembership({ accessLevel: 'member' });
  const leads = [ministryMembership({ accessLevel: 'leader' })];
  const leadsAnother = [
    ministryMembership({ ministryId: otherMinistryId, accessLevel: 'leader' }),
  ];
  const serves = [ministryMembership({ accessLevel: 'volunteer' })];
  const own = participate(volunteerId);
  const anothers = participate(otherVolunteerId);

  it.each([
    ['a Church admin manages the Church', admin, [], manageChurch, true],
    ['a member does not manage the Church', member, [], manageChurch, false],
    ['a leader does not manage the Church', member, leads, manageChurch, false],
    ['a Church admin manages any Ministry', admin, [], manageMinistry, true],
    ['a leader manages their Ministry', member, leads, manageMinistry, true],
    [
      'a leader does not manage another Ministry',
      member,
      leadsAnother,
      manageMinistry,
      false,
    ],
    ['a volunteer does not manage', member, serves, manageMinistry, false],
    ['a member does not manage a Ministry', member, [], manageMinistry, false],
    [
      'a Church admin who does not serve has no own record',
      admin,
      [],
      own,
      false,
    ],
    ['a member who does not serve has no own record', member, [], own, false],
    ['a volunteer reaches their own record', member, serves, own, true],
    ['a leader reaches their own record', member, leads, own, true],
    ['a volunteer does not reach another’s', member, serves, anothers, false],
    ['leading gives nobody else’s own record', member, leads, anothers, false],
    [
      'a Church admin who serves reaches only theirs',
      admin,
      serves,
      anothers,
      false,
    ],
  ] as const)('%s', (_name, churchMembership, ministryMemberships, question, expected) => {
    const asking = actor({
      churchMembership,
      ministryMemberships: [...ministryMemberships],
    });
    expect(ask({ actor: asking, question })).toEqual(
      expected
        ? { allowed: true }
        : { allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' },
    );
    // The same refusal about a record they may not know of hides it.
    expect(ask({ actor: asking, question, scope: 'object' })).toEqual(
      expected
        ? { allowed: true }
        : { allowed: false, reason: 'OUTSIDE_SCOPE' },
    );
  });

  it('allows a serving collection for a leader without Roles but denies an orphan Volunteer profile', () => {
    const anywhere = (ministryMemberships: MinistryMembershipFact[]) =>
      AuthorityService.decideAnywhere({
        catalog: corePermissionCatalog,
        actor: actor({ ministryMemberships }),
        permission: 'core:own-dashboard.view',
      });
    expect(anywhere(leads)).toEqual({ allowed: true });
    expect(anywhere([])).toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });
});

// ---------------------------------------------------------------------------
// Ministry Invitations — managing one stored offer at its own Access Level
// ---------------------------------------------------------------------------

describe('AuthorityService — changing an invitation', () => {
  const offer = (
    record: Pick<InvitationChangeRecord, 'ministryId' | 'ministryAccessLevel'>,
  ): CorePermissionQuestion => ({
    permission: 'core:invitations.change',
    record: { churchId, ...record },
  });
  const volunteerOffer = offer({
    ministryId,
    ministryAccessLevel: 'volunteer',
  });
  const leaderOffer = offer({ ministryId, ministryAccessLevel: 'leader' });
  const churchOffer = offer({ ministryId: null, ministryAccessLevel: null });
  const admin = churchMembership({ accessLevel: 'admin' });
  const leads = [ministryMembership({ accessLevel: 'leader' })];

  it.each([
    {
      name: 'admin manages a leader-level offer without any Ministry Membership',
      churchMembership: admin,
      ministryMemberships: [],
      question: leaderOffer,
      expectReason: undefined,
    },
    {
      name: 'admin manages a Church offer',
      churchMembership: admin,
      ministryMemberships: [],
      question: churchOffer,
      expectReason: undefined,
    },
    {
      name: 'leader manages a volunteer-level offer in their own Ministry',
      churchMembership: churchMembership({ accessLevel: 'member' }),
      ministryMemberships: leads,
      question: volunteerOffer,
      expectReason: undefined,
    },
    {
      name: 'leader may not manage a leader-level offer in their own Ministry',
      churchMembership: churchMembership({ accessLevel: 'member' }),
      ministryMemberships: leads,
      question: leaderOffer,
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'leader of another Ministry may not manage a volunteer-level offer',
      churchMembership: churchMembership({ accessLevel: 'member' }),
      ministryMemberships: [
        ministryMembership({
          ministryId: otherMinistryId,
          accessLevel: 'leader',
        }),
      ],
      question: volunteerOffer,
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'volunteer of the Ministry may not manage its offers',
      churchMembership: churchMembership({ accessLevel: 'member' }),
      ministryMemberships: [ministryMembership({ accessLevel: 'volunteer' })],
      question: volunteerOffer,
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'leader may not manage a Church offer',
      churchMembership: churchMembership({ accessLevel: 'member' }),
      ministryMemberships: leads,
      question: churchOffer,
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'a leadership recorded in another Church is conflicting scope',
      churchMembership: churchMembership({ accessLevel: 'member' }),
      ministryMemberships: [
        ministryMembership({ accessLevel: 'leader', churchId: otherChurchId }),
      ],
      question: volunteerOffer,
      expectReason: 'CONFLICTING_SCOPE',
    },
  ])('$name', ({
    churchMembership,
    ministryMemberships,
    question,
    expectReason,
  }) => {
    const decision = ask({
      actor: actor({ churchMembership, ministryMemberships }),
      question,
    });

    expect(denyReason(decision)).toBe(expectReason);
  });
});

describe('AuthorityService — changing a Ministry Membership', () => {
  const otherUserId = 'usr_2' as UserId;
  const admin = churchMembership({ accessLevel: 'admin' });
  const member = churchMembership({ accessLevel: 'member' });
  const leads = [ministryMembership({ accessLevel: 'leader' })];

  interface TargetInput {
    operation: MinistryMembershipOperation;
    level: 'leader' | 'volunteer';
    subject?: UserId;
  }

  const target = ({
    operation,
    level,
    subject = otherUserId,
  }: TargetInput): CorePermissionQuestion =>
    // Making or unmaking a leader gives or takes an Access Role.
    operation === 'changeLevel'
      ? {
          permission: 'core:access-roles.change',
          record: {
            churchId,
            ministryId,
            accessRole: 'ministry-leader',
            isSelf: subject === userId,
          },
        }
      : {
          permission: 'core:ministry-members.change',
          record: {
            churchId,
            ministryId,
            subjectUserId: subject,
            ministryAccessLevel: level,
            operation,
          },
        };

  it.each([
    {
      name: 'admin without a Volunteer profile edits a leader’s Roles',
      churchMembership: admin,
      ministryMemberships: [],
      question: target({ operation: 'editRoles', level: 'leader' }),
      expectReason: undefined,
    },
    {
      name: 'admin changes a Ministry Access Level',
      churchMembership: admin,
      ministryMemberships: [],
      question: target({ operation: 'changeLevel', level: 'leader' }),
      expectReason: undefined,
    },
    {
      name: 'admin ends a leader membership',
      churchMembership: admin,
      ministryMemberships: [],
      question: target({ operation: 'endMembership', level: 'leader' }),
      expectReason: undefined,
    },
    {
      name: 'leader edits a volunteer-level member’s Roles',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({ operation: 'editRoles', level: 'volunteer' }),
      expectReason: undefined,
    },
    {
      name: 'leader edits their own Roles',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({
        operation: 'editRoles',
        level: 'leader',
        subject: userId,
      }),
      expectReason: undefined,
    },
    {
      name: 'leader may not edit a peer leader’s Roles',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({ operation: 'editRoles', level: 'leader' }),
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'leader ends a volunteer-level membership',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({ operation: 'endMembership', level: 'volunteer' }),
      expectReason: undefined,
    },
    {
      name: 'leader may not end their own leader membership',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({
        operation: 'endMembership',
        level: 'leader',
        subject: userId,
      }),
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'leader may not change even a volunteer’s level',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({ operation: 'changeLevel', level: 'volunteer' }),
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'admin adds themselves as Ministry leader',
      churchMembership: admin,
      ministryMemberships: [],
      question: target({ operation: 'add', level: 'leader', subject: userId }),
      expectReason: undefined,
    },
    {
      name: 'leader adds a Church Member at volunteer level',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({ operation: 'add', level: 'volunteer' }),
      expectReason: undefined,
    },
    {
      name: 'leader may not add at leader level',
      churchMembership: member,
      ministryMemberships: leads,
      question: target({ operation: 'add', level: 'leader' }),
      expectReason: 'INSUFFICIENT_ACCESS_LEVEL',
    },
    {
      name: 'leading another Ministry gives no right to add to this one',
      churchMembership: member,
      ministryMemberships: [
        ministryMembership({
          ministryId: otherMinistryId,
          accessLevel: 'leader',
        }),
      ],
      question: target({ operation: 'add', level: 'volunteer' }),
      expectReason: 'OUTSIDE_SCOPE',
    },
    {
      name: 'a volunteer of the Ministry is outside its management scope',
      churchMembership: member,
      ministryMemberships: [ministryMembership({ accessLevel: 'volunteer' })],
      question: target({ operation: 'editRoles', level: 'volunteer' }),
      expectReason: 'OUTSIDE_SCOPE',
    },
    {
      name: 'leading another Ministry gives no scope over this one',
      churchMembership: member,
      ministryMemberships: [
        ministryMembership({
          ministryId: otherMinistryId,
          accessLevel: 'leader',
        }),
      ],
      question: target({ operation: 'editRoles', level: 'volunteer' }),
      expectReason: 'OUTSIDE_SCOPE',
    },
  ])('$name', ({
    churchMembership,
    ministryMemberships,
    question,
    expectReason,
  }) => {
    const decision = ask({
      actor: actor({ churchMembership, ministryMemberships }),
      question,
      scope: 'withinMinistry',
    });

    expect(denyReason(decision)).toBe(expectReason);
  });
});

describe('AuthorityService — own records', () => {
  const ownNotifications = {
    permission: 'core:own-notifications.view',
    record: { churchId, userId },
  } as const;

  it.each([
    'member',
    'admin',
  ] as const)('a %s with no Volunteer profile reaches their own Notifications', (accessLevel) => {
    const decision = ask({
      actor: actor({
        volunteerId: null,
        churchMembership: churchMembership({ accessLevel }),
      }),
      question: ownNotifications,
    });
    expect(allowed(decision)).toBe(true);
  });

  it('denies their Notifications without a current Church Membership', () => {
    const decision = ask({
      actor: actor({ churchMembership: null }),
      question: ownNotifications,
    });
    expect(denyReason(decision)).toBe('NO_CHURCH_MEMBERSHIP');
  });

  it('never lets an admin into somebody else’s Notifications', () => {
    const decision = ask({
      actor: actor({
        churchMembership: churchMembership({ accessLevel: 'admin' }),
      }),
      question: {
        ...ownNotifications,
        record: { churchId, userId: 'usr_2' as UserId },
      },
    });
    expect(denyReason(decision)).toBe('INSUFFICIENT_ACCESS_LEVEL');
  });
});

describe('AuthorityService — what a refusal reveals', () => {
  it('hides a record of no Ministry from who may only learn about their own', () => {
    const decision = ask({
      actor: actor({
        ministryMemberships: [ministryMembership({ accessLevel: 'leader' })],
      }),
      question: {
        permission: 'core:access-roles.change',
        record: {
          churchId,
          accessRole: 'admin',
          ministryId: null,
          isSelf: false,
        },
      },
      scope: 'withinMinistry',
    });
    expect(denyReason(decision)).toBe('OUTSIDE_SCOPE');
  });
});

describe('AuthorityService — a question without a record', () => {
  const permission = 'core:ministry-members.change';

  it('allows who holds the permission somewhere and refuses everyone else', () => {
    const anywhere = (asking: AuthorityActor) =>
      AuthorityService.decideAnywhere({
        catalog: corePermissionCatalog,
        actor: asking,
        permission,
      });
    const leads = [ministryMembership({ accessLevel: 'leader' })];
    expect(anywhere(actor({ ministryMemberships: leads }))).toEqual({
      allowed: true,
    });
    expect(
      anywhere(actor({ ministryMemberships: [ministryMembership()] })),
    ).toEqual({ allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' });
    expect(anywhere(actor({ churchMembership: null }))).toEqual({
      allowed: false,
      reason: 'NO_CHURCH_MEMBERSHIP',
    });
  });

  it('passes on any failure that is not a refusal', () => {
    const broken = {
      permissions: corePermissionCatalog.permissions,
      accessFor: () => ({
        can: () => false,
        conditionsFor: () => [],
        requireAnywhere: () => {
          throw new Error('broken catalog');
        },
      }),
    };
    expect(() =>
      AuthorityService.decideAnywhere({
        catalog: broken,
        actor: actor(),
        permission,
      }),
    ).toThrow('broken catalog');
  });
});

describe('AuthorityService — Church admin question', () => {
  it.each([
    { accessLevel: 'admin' as const, expected: true },
    { accessLevel: 'member' as const, expected: false },
  ])('accessLevel=$accessLevel -> isChurchAdmin=$expected', ({
    accessLevel,
    expected,
  }) => {
    expect(AuthorityService.isChurchAdmin({ accessLevel })).toBe(expected);
  });
});
