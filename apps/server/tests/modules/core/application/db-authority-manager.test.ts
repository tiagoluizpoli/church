import { NotFoundError } from '@lunalabs/building-blocks';
import type { PermissionRules } from '@lunalabs/permissions';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import type {
  AuthorityActor,
  MinistryMembershipFact,
} from '@/modules/core/domain/authority/types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

/** Volunteer Scheduling on, as in every new Church. */
const SCHEDULING_ON = ['scheduling'];
const churchId = 'chu_home' as ChurchId;
const otherChurchId = 'chu_other' as ChurchId;
const ministryId = 'min_worship' as MinistryId;
const userId = 'usr_1' as UserId;

function adminActor(): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId: churchId,
    churchMembership: churchMembershipFact({
      churchId,
      memberId: 'member_1',
      accessRoles: ['admin'],
      modulesOn: ['scheduling'],
    }),
    ministryMemberships: [],
  };
}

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

function ministryLeaderActor(): AuthorityActor {
  return {
    userId,
    volunteerId: 'vol_1' as never,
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
        ministryId,
        accessLevel: 'leader',
        qualifiedRoleIds: [],
      },
    ],
  };
}

const changesCalendar = {
  permission: 'core:calendar.change',
  record: { churchId },
} as const;

const seesOffers = {
  permission: 'core:invitations.view',
  record: { churchId, ministryId },
} as const;

interface RuleNames {
  held: readonly string[];
  own: readonly string[];
}

/** Which permissions the rules hold, in their order; conditions are asked elsewhere. */
function namesIn({ held, own }: PermissionRules): RuleNames {
  return { held: held.map(({ permission }) => permission), own };
}

const NOTHING: RuleNames = { held: [], own: [] };
const MEMBER_OWN = [
  'core:own-notifications.view',
  'core:own-notifications.change',
  'core:own-access-roles.change',
];
/** What an Admin's role states first; the rest it holds by derivation. */
const ADMIN_STATED = 'core:access-roles.change';
const CORE_GRANTS = [
  'core:church-settings.view',
  'core:church-settings.change',
  'core:modules.view',
  'core:modules.change',
  'core:calendar.view',
  'core:calendar.change',
  'core:event-templates.view',
  'core:event-templates.change',
  'core:ministries.view',
  'core:ministries.change',
  'core:ministry-structure.view',
  'core:ministry-structure.change',
  'core:ministry-members.view',
  'core:ministry-members.change',
  'core:people.view',
  'core:invitations.view',
  'core:invitations.change',
];
const LEADER_GRANTS = [
  'core:ministries.view',
  'core:ministry-structure.view',
  'core:ministry-structure.change',
  'core:ministry-members.view',
  'core:ministry-members.change',
  'core:people.view',
  'core:invitations.view',
  'core:invitations.change',
];

const actorRepository = { resolveActor: vi.fn() };
const scopeRepository = { listSchedulingScopes: vi.fn() };
const ministryRepository = { getById: vi.fn() };

function createManager(): DbAuthorityManager {
  return new DbAuthorityManager({
    actorRepository: actorRepository as never,
    scopeRepository: scopeRepository as never,
    ministryRepository: ministryRepository as never,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('DbAuthorityManager', () => {
  it('lists the Churches the User administers or leads in, from one scope read', async () => {
    const adminOf = 'chu_admin_of' as ChurchId;
    const leaderIn = 'chu_leader_in' as ChurchId;
    const memberOf = 'chu_member_of' as ChurchId;
    const churchIds = [adminOf, leaderIn, memberOf];
    scopeRepository.listSchedulingScopes.mockResolvedValueOnce([
      {
        churchId: adminOf,
        churchAccessLevel: 'admin',
        leadsMinistry: false,
        modulesOn: ['scheduling'],
      },
      {
        churchId: leaderIn,
        churchAccessLevel: 'member',
        leadsMinistry: true,
        modulesOn: ['scheduling'],
      },
      {
        churchId: memberOf,
        churchAccessLevel: 'member',
        leadsMinistry: false,
        modulesOn: ['scheduling'],
      },
    ]);

    await expect(
      createManager().listSchedulingChurchIds({ userId, churchIds }),
    ).resolves.toEqual([adminOf, leaderIn]);
    expect(
      scopeRepository.listSchedulingScopes,
    ).toHaveBeenCalledExactlyOnceWith({ userId, churchIds });
  });

  it('lists scheduling Churches in scope-read order, an admin who also leads once, reading no actor', async () => {
    const plainFirst = 'chu_plain_first' as ChurchId;
    const adminAndLeader = 'chu_admin_and_leader' as ChurchId;
    const leaderLast = 'chu_leader_last' as ChurchId;
    const churchIds = [leaderLast, adminAndLeader, plainFirst];
    scopeRepository.listSchedulingScopes.mockResolvedValueOnce([
      {
        churchId: plainFirst,
        churchAccessLevel: 'member',
        leadsMinistry: false,
        modulesOn: ['scheduling'],
      },
      {
        churchId: adminAndLeader,
        churchAccessLevel: 'admin',
        leadsMinistry: true,
        modulesOn: ['scheduling'],
      },
      {
        churchId: leaderLast,
        churchAccessLevel: 'member',
        leadsMinistry: true,
        modulesOn: ['scheduling'],
      },
    ]);

    await expect(
      createManager().listSchedulingChurchIds({ userId, churchIds }),
    ).resolves.toEqual([adminAndLeader, leaderLast]);
    expect(actorRepository.resolveActor).not.toHaveBeenCalled();
  });

  it('leaves out a Church that has Volunteer Scheduling off, whatever the role', async () => {
    const on = 'chu_on' as ChurchId;
    const off = 'chu_off' as ChurchId;
    const churchIds = [off, on];
    const role = { churchAccessLevel: 'admin', leadsMinistry: true };
    scopeRepository.listSchedulingScopes.mockResolvedValueOnce([
      { churchId: off, ...role, modulesOn: ['kids'] },
      { churchId: on, ...role, modulesOn: ['scheduling'] },
    ]);

    await expect(
      createManager().listSchedulingChurchIds({ userId, churchIds }),
    ).resolves.toEqual([on]);
  });

  it('lists no scheduling Church when the scope read returns none', async () => {
    scopeRepository.listSchedulingScopes.mockResolvedValueOnce([]);

    await expect(
      createManager().listSchedulingChurchIds({
        userId,
        churchIds: [churchId],
      }),
    ).resolves.toEqual([]);
  });

  it('decidePermission allows a Church admin and denies a plain member', async () => {
    const manager = createManager();

    actorRepository.resolveActor.mockResolvedValueOnce(adminActor());
    await expect(
      manager.decidePermission({ churchId, userId, question: changesCalendar }),
    ).resolves.toEqual({ allowed: true });

    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.decidePermission({ churchId, userId, question: changesCalendar }),
    ).resolves.toEqual({ allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' });

    expect(actorRepository.resolveActor).toHaveBeenCalledWith({
      userId,
      activeChurchId: churchId,
    });
  });

  it("reuses the request's own caller and reads afresh for any other User or Church", async () => {
    const manager = createManager();
    await expect(
      manager.decidePermission({
        churchId,
        userId,
        actor: adminActor(),
        question: changesCalendar,
      }),
    ).resolves.toEqual({ allowed: true });
    expect(actorRepository.resolveActor).not.toHaveBeenCalled();

    actorRepository.resolveActor.mockResolvedValue(memberActor());
    const otherUser = { ...adminActor(), userId: 'usr_2' as UserId };
    await expect(
      manager.decidePermission({
        churchId,
        userId,
        actor: otherUser,
        question: changesCalendar,
      }),
    ).resolves.toEqual({ allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' });
    const otherChurch = { ...adminActor(), activeChurchId: otherChurchId };
    await expect(
      manager.decidePermission({
        churchId,
        userId,
        actor: otherChurch,
        question: changesCalendar,
      }),
    ).resolves.toEqual({ allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' });
    expect(actorRepository.resolveActor).toHaveBeenCalledTimes(2);
    expect(actorRepository.resolveActor).toHaveBeenCalledWith({
      userId,
      activeChurchId: churchId,
    });
  });

  it("reads the actor again for a check inside a transaction, ignoring the request's caller", async () => {
    const manager = createManager();
    const tx = {} as never;
    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());

    await expect(
      manager.decidePermission({
        churchId,
        userId,
        actor: adminActor(),
        tx,
        question: changesCalendar,
      }),
    ).resolves.toEqual({ allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' });
    expect(actorRepository.resolveActor).toHaveBeenCalledExactlyOnceWith({
      userId,
      activeChurchId: churchId,
      tx,
    });
  });

  it('decidePermissionAnywhere admits ChurchAdmins and actual leaders, but not plain members', async () => {
    const manager = createManager();
    const permission = 'core:ministry-structure.change';

    actorRepository.resolveActor.mockResolvedValueOnce(adminActor());
    await expect(
      manager.decidePermissionAnywhere({ churchId, userId, permission }),
    ).resolves.toEqual({ allowed: true });

    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.decidePermissionAnywhere({ churchId, userId, permission }),
    ).resolves.toEqual({ allowed: true });

    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.decidePermissionAnywhere({ churchId, userId, permission }),
    ).resolves.toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });

  it('decidePermission allows the Ministry leader and denies a plain member', async () => {
    const manager = createManager();

    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.decidePermission({ churchId, userId, question: seesOffers }),
    ).resolves.toEqual({ allowed: true });

    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.decidePermission({ churchId, userId, question: seesOffers }),
    ).resolves.toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });

  it('decidePermissionAnywhere answers the function alone, for any record', async () => {
    const manager = createManager();
    const permission = 'core:ministry-members.change';

    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.decidePermissionAnywhere({ churchId, userId, permission }),
    ).resolves.toEqual({ allowed: true });

    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.decidePermissionAnywhere({ churchId, userId, permission }),
    ).resolves.toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });

  it('decideMinistryPermission hides a Ministry that is missing or out of reach', async () => {
    const manager = createManager();
    const ask = (asked: MinistryId) =>
      manager.decideMinistryPermission({
        churchId,
        userId,
        ministryId: asked,
        permission: 'core:ministry-structure.change',
      });
    actorRepository.resolveActor.mockResolvedValue(adminActor());
    ministryRepository.getById.mockRejectedValueOnce(
      new NotFoundError('missing'),
    );
    await expect(ask(ministryId)).resolves.toEqual({
      allowed: false,
      reason: 'RESOURCE_NOT_FOUND',
    });

    ministryRepository.getById.mockResolvedValue({ id: ministryId });
    await expect(ask(ministryId)).resolves.toEqual({ allowed: true });
    actorRepository.resolveActor.mockResolvedValue(ministryLeaderActor());
    await expect(ask(ministryId)).resolves.toEqual({ allowed: true });
    await expect(ask('min_kids' as MinistryId)).resolves.toEqual({
      allowed: false,
      reason: 'OUTSIDE_SCOPE',
    });

    ministryRepository.getById.mockRejectedValueOnce(new Error('no database'));
    await expect(ask(ministryId)).rejects.toThrow('no database');
  });

  it('resolveAccess hands out what each caller may do, and nothing to facts of another Church', async () => {
    const manager = createManager();
    const heldBy = async (actor: AuthorityActor) => {
      actorRepository.resolveActor.mockResolvedValueOnce(actor);
      const access = await manager.resolveAccess({ churchId, userId });
      return access.conditionsFor({ permission: 'core:people.view' });
    };
    const stale = churchMembershipFact({
      churchId: otherChurchId,
      memberId: 'member_1',
      accessRoles: ['admin'],
      modulesOn: ['scheduling'],
    });

    expect(await heldBy(adminActor())).toEqual([{ churchId }]);
    expect(await heldBy(ministryLeaderActor())).toEqual([
      { churchId, ministryId },
    ]);
    expect(await heldBy(memberActor())).toEqual([]);
    expect(
      await heldBy({ ...ministryLeaderActor(), churchMembership: stale }),
    ).toEqual([]);
    expect(await heldBy({ ...adminActor(), churchMembership: null })).toEqual(
      [],
    );
  });

  describe('a Ministry leader and the level of a membership', () => {
    const level = (target: 'leader' | 'volunteer', where: MinistryId) => ({
      ministryId: where,
      subjectUserId: 'usr_2' as UserId,
      ministryAccessLevel: target,
    });
    const elsewhere = 'min_kids' as MinistryId;

    // Today's answers: 403 in a Ministry they lead, 404 (hidden) in any other.
    it.each([
      {
        target: level('volunteer', ministryId),
        reason: 'INSUFFICIENT_ACCESS_LEVEL',
      },
      {
        target: level('leader', ministryId),
        reason: 'INSUFFICIENT_ACCESS_LEVEL',
      },
      { target: level('volunteer', elsewhere), reason: 'OUTSIDE_SCOPE' },
      { target: level('leader', elsewhere), reason: 'OUTSIDE_SCOPE' },
    ])('is refused $target.ministryAccessLevel in $target.ministryId as $reason', async ({
      target,
      reason,
    }) => {
      actorRepository.resolveActor.mockResolvedValue(ministryLeaderActor());
      await expect(
        createManager().decideManageMinistryMembership({
          churchId,
          userId,
          target: { ...target, operation: 'changeLevel' },
        }),
      ).resolves.toEqual({ allowed: false, reason });
    });

    it('is never offered as an action, in or out of their Ministries', async () => {
      actorRepository.resolveActor.mockResolvedValue(ministryLeaderActor());
      await expect(
        createManager().canManageMinistryMemberships({
          churchId,
          userId,
          targets: [
            level('volunteer', ministryId),
            level('leader', ministryId),
            level('volunteer', elsewhere),
          ],
        }),
      ).resolves.toEqual([
        { editRoles: true, changeLevel: false, endMembership: true },
        { editRoles: false, changeLevel: false, endMembership: false },
        { editRoles: false, changeLevel: false, endMembership: false },
      ]);
    });

    it('is offered to an admin everywhere', async () => {
      actorRepository.resolveActor.mockResolvedValue(adminActor());
      await expect(
        createManager().canManageMinistryMemberships({
          churchId,
          userId,
          targets: [level('leader', ministryId), level('volunteer', elsewhere)],
        }),
      ).resolves.toEqual([
        { editRoles: true, changeLevel: true, endMembership: true },
        { editRoles: true, changeLevel: true, endMembership: true },
      ]);
    });
  });

  it('preserves simultaneous admin, actual leadership and serving capacities without Roles', async () => {
    const manager = createManager();
    const leader = ministryLeaderActor();
    actorRepository.resolveActor.mockResolvedValue({
      ...leader,
      churchMembership: churchMembershipFact({
        churchId,
        memberId: 'mem_1',
        accessRoles: ['admin'],
        modulesOn: ['scheduling'],
      }),
      ministryMemberships: [
        ...leader.ministryMemberships,
        ...leader.ministryMemberships,
        {
          churchId,
          ministryId: 'min_member' as MinistryId,
          accessLevel: 'member',
          qualifiedRoleIds: [],
        },
      ],
    });
    ministryRepository.getById.mockResolvedValue({ name: 'Worship' });
    const { rules, ...capabilities } = await manager.resolveCallerCapabilities({
      churchId,
      userId,
    });
    expect(capabilities).toEqual({
      churchId,
      memberId: 'mem_1',
      modulesOn: SCHEDULING_ON,
      moduleLocks: [
        { module: 'scheduling', locked: false, lockWaiting: false },
      ],
    });
    expect(namesIn(rules)).toEqual({
      held: [ADMIN_STATED, ...CORE_GRANTS],
      own: [...MEMBER_OWN, 'core:own-dashboard.view'],
    });
  });

  it("sends a leader's rules as the catalog holds them, the own ones by name", async () => {
    actorRepository.resolveActor.mockResolvedValue(ministryLeaderActor());
    const { rules } = await createManager().resolveCallerCapabilities({
      churchId,
      userId,
    });
    const inMinistry = [{ churchId, ministryId }];
    expect(rules).toEqual({
      version: 1,
      scopeId: churchId,
      held: [
        { permission: 'core:ministries.view', conditions: inMinistry },
        { permission: 'core:ministry-structure.view', conditions: inMinistry },
        {
          permission: 'core:ministry-structure.change',
          conditions: inMinistry,
        },
        { permission: 'core:ministry-members.view', conditions: inMinistry },
        {
          permission: 'core:ministry-members.change',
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
              subjectUserId: userId,
              operation: 'editRoles',
            },
          ],
        },
        { permission: 'core:people.view', conditions: inMinistry },
        { permission: 'core:invitations.view', conditions: inMinistry },
        {
          permission: 'core:invitations.change',
          conditions: [
            { churchId, ministryId, ministryAccessLevel: 'volunteer' },
          ],
        },
      ],
      own: [...MEMBER_OWN, 'core:own-dashboard.view'],
    });
  });

  describe('resolveCallerCapabilities projection matrix', () => {
    const volunteerId = 'vol_1' as never;
    const servedId = 'min_member' as MinistryId;
    const membership = (
      overrides: Partial<MinistryMembershipFact> = {},
    ): MinistryMembershipFact => ({
      churchId,
      ministryId,
      accessLevel: 'volunteer',
      qualifiedRoleIds: [],
      ...overrides,
    });
    const cases: Array<
      [
        string,
        Partial<AuthorityActor>,
        RuleNames,
        readonly string[],
        string | null,
      ]
    > = [
      [
        'admin who serves (no leadership) keeps serving',
        {
          churchMembership: churchMembershipFact({
            churchId,
            memberId: 'member_1',
            accessRoles: ['admin'],
            modulesOn: ['scheduling'],
          }),
          volunteerId,
          ministryMemberships: [membership({ ministryId: servedId })],
        },
        {
          held: [ADMIN_STATED, ...CORE_GRANTS],
          own: [...MEMBER_OWN, 'core:own-dashboard.view'],
        },
        SCHEDULING_ON,
        'member_1',
      ],
      [
        'leader with Roles',
        {
          volunteerId,
          ministryMemberships: [
            membership({
              accessLevel: 'leader',
              qualifiedRoleIds: ['rol_1' as never],
            }),
          ],
        },
        {
          held: LEADER_GRANTS,
          own: [...MEMBER_OWN, 'core:own-dashboard.view'],
        },
        SCHEDULING_ON,
        'member_1',
      ],
      [
        'Volunteer only',
        { volunteerId, ministryMemberships: [membership()] },
        { held: [], own: [...MEMBER_OWN, 'core:own-dashboard.view'] },
        SCHEDULING_ON,
        'member_1',
      ],
      [
        'orphan Volunteer profile (no active Ministry Membership)',
        { volunteerId, ministryMemberships: [] },
        { held: [], own: MEMBER_OWN },
        SCHEDULING_ON,
        'member_1',
      ],
      [
        'Ministry Membership from another Church is excluded',
        {
          volunteerId,
          ministryMemberships: [
            membership({ churchId: otherChurchId, accessLevel: 'leader' }),
          ],
        },
        { held: [], own: MEMBER_OWN },
        SCHEDULING_ON,
        'member_1',
      ],
      [
        'missing Church Membership grants nothing',
        {
          churchMembership: null,
          volunteerId,
          ministryMemberships: [membership({ accessLevel: 'leader' })],
        },
        NOTHING,
        [],
        null,
      ],
      [
        'stale Church Membership grants nothing',
        {
          churchMembership: churchMembershipFact({
            churchId: otherChurchId,
            memberId: 'member_1',
            accessRoles: ['admin'],
            modulesOn: ['scheduling'],
          }),
          volunteerId,
          ministryMemberships: [membership({ accessLevel: 'leader' })],
        },
        NOTHING,
        [],
        null,
      ],
    ];

    it.each(
      cases,
    )('%s', async (_name, actor, ruleNames, modulesOn, memberId) => {
      actorRepository.resolveActor.mockResolvedValue({
        ...memberActor(),
        ...actor,
      });
      ministryRepository.getById.mockResolvedValue({ name: 'Worship' });
      const { rules, ...capabilities } =
        await createManager().resolveCallerCapabilities({ churchId, userId });
      expect(capabilities).toEqual({
        churchId,
        memberId,
        modulesOn,
        // Nothing in these rows is locked: each Module that is on reads as unlocked.
        moduleLocks: modulesOn.map((module) => ({
          module,
          locked: false,
          lockWaiting: false,
        })),
      });
      expect(namesIn(rules)).toEqual(ruleNames);
      expect(rules.scopeId).toBe(churchId);
    });

    it("names the caller's own Church Member id, and none from a membership of another Church", async () => {
      const manager = createManager();
      const own = churchMembershipFact({
        churchId,
        accessRoles: [],
        memberId: 'mem_1',
        modulesOn: [],
      });
      actorRepository.resolveActor.mockResolvedValueOnce({
        ...memberActor(),
        churchMembership: own,
      });
      const mine = await manager.resolveCallerCapabilities({
        churchId,
        userId,
      });
      expect(mine.memberId).toBe('mem_1');

      actorRepository.resolveActor.mockResolvedValueOnce({
        ...memberActor(),
        churchMembership: { ...own, churchId: 'church_other' as never },
      });
      const stale = await manager.resolveCallerCapabilities({
        churchId,
        userId,
      });
      expect(stale.memberId).toBeNull();
    });
  });

  it('conceals missing and unauthorized management targets through object decisions', async () => {
    const manager = createManager();
    const permission = 'core:ministry-structure.change';
    ministryRepository.getById.mockRejectedValueOnce(
      new NotFoundError('missing'),
    );
    await expect(
      manager.decideMinistryPermission({
        churchId,
        ministryId,
        userId,
        permission,
      }),
    ).resolves.toEqual({ allowed: false, reason: 'RESOURCE_NOT_FOUND' });
    ministryRepository.getById.mockResolvedValueOnce({ id: ministryId });
    actorRepository.resolveActor.mockResolvedValue(memberActor());
    await expect(
      manager.decideMinistryPermission({
        churchId,
        ministryId,
        userId,
        permission,
      }),
    ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
  });

  it('denies a resource whose resolved Ministry belongs to a different Church', async () => {
    const manager = createManager();

    actorRepository.resolveActor.mockResolvedValueOnce({
      ...ministryLeaderActor(),
      activeChurchId: otherChurchId,
      churchMembership: churchMembershipFact({
        churchId: otherChurchId,
        memberId: 'member_1',
        accessRoles: [],
        modulesOn: ['scheduling'],
      }),
    });
    await expect(
      manager.decidePermission({
        churchId: otherChurchId,
        userId,
        question: {
          permission: 'core:invitations.view',
          record: { churchId: otherChurchId, ministryId },
        },
      }),
    ).resolves.toMatchObject({ allowed: false });
  });
  it('distinguishes hidden records from a lacked permission by scope', async () => {
    const manager = createManager();
    actorRepository.resolveActor.mockResolvedValue(memberActor());
    const asked = { churchId, userId, question: seesOffers };
    await expect(
      manager.decidePermission({ ...asked, scope: 'object' }),
    ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
    await expect(
      manager.decidePermission({ ...asked, scope: 'function' }),
    ).resolves.toEqual({ allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' });
  });
});
