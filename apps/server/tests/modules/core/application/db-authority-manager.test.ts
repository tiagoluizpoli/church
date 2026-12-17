import { NotFoundError } from '@lunalabs/building-blocks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import type {
  AuthorityActor,
  MinistryMembershipFact,
} from '@/modules/core/domain/authority/types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';

const churchId = 'chu_home' as ChurchId;
const otherChurchId = 'chu_other' as ChurchId;
const ministryId = 'min_worship' as MinistryId;
const userId = 'usr_1' as UserId;

function adminActor(): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId: churchId,
    churchMembership: { churchId, accessRoles: ['admin'] },
    ministryMemberships: [],
  };
}

function memberActor(): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId: churchId,
    churchMembership: { churchId, accessRoles: [] },
    ministryMemberships: [],
  };
}

function ministryLeaderActor(): AuthorityActor {
  return {
    userId,
    volunteerId: 'vol_1' as never,
    activeChurchId: churchId,
    churchMembership: { churchId, accessRoles: [] },
    ministryMemberships: [
      {
        churchId,
        ministryId,
        ministryName: 'Worship',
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
      { churchId: adminOf, churchAccessLevel: 'admin', leadsMinistry: false },
      { churchId: leaderIn, churchAccessLevel: 'member', leadsMinistry: true },
      { churchId: memberOf, churchAccessLevel: 'member', leadsMinistry: false },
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
      },
      {
        churchId: adminAndLeader,
        churchAccessLevel: 'admin',
        leadsMinistry: true,
      },
      {
        churchId: leaderLast,
        churchAccessLevel: 'member',
        leadsMinistry: true,
      },
    ]);

    await expect(
      createManager().listSchedulingChurchIds({ userId, churchIds }),
    ).resolves.toEqual([adminAndLeader, leaderLast]);
    expect(actorRepository.resolveActor).not.toHaveBeenCalled();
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
    const stale = { churchId: otherChurchId, accessRoles: ['admin'] };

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

  it('resolveReach gives an admin the Church, a leader their Ministries and a member nothing', async () => {
    const manager = createManager();
    const reach = { churchId, userId, permission: 'core:people.view' as const };

    actorRepository.resolveActor.mockResolvedValueOnce(adminActor());
    await expect(manager.resolveReach(reach)).resolves.toEqual({
      kind: 'church',
    });
    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(manager.resolveReach(reach)).resolves.toEqual({
      kind: 'ministries',
      ministryIds: [ministryId],
    });
    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(manager.resolveReach(reach)).resolves.toBeNull();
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
      churchMembership: { churchId, accessRoles: ['admin'] },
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
    await expect(
      manager.resolveCallerCapabilities({ churchId, userId }),
    ).resolves.toEqual({
      churchId,
      isChurchAdmin: true,
      ledMinistries: [{ ministryId, name: 'Worship' }],
      hasVolunteerMembership: true,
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
      ministryName: 'Worship',
      accessLevel: 'volunteer',
      qualifiedRoleIds: [],
      ...overrides,
    });
    const led = [{ ministryId, name: 'Worship' }];

    const cases: Array<[string, Partial<AuthorityActor>, object]> = [
      [
        'admin who serves (no leadership) keeps serving',
        {
          churchMembership: { churchId, accessRoles: ['admin'] },
          volunteerId,
          ministryMemberships: [membership({ ministryId: servedId })],
        },
        {
          isChurchAdmin: true,
          ledMinistries: [],
          hasVolunteerMembership: true,
        },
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
          isChurchAdmin: false,
          ledMinistries: led,
          hasVolunteerMembership: true,
        },
      ],
      [
        'Volunteer only',
        { volunteerId, ministryMemberships: [membership()] },
        {
          isChurchAdmin: false,
          ledMinistries: [],
          hasVolunteerMembership: true,
        },
      ],
      [
        'orphan Volunteer profile (no active Ministry Membership)',
        { volunteerId, ministryMemberships: [] },
        {
          isChurchAdmin: false,
          ledMinistries: [],
          hasVolunteerMembership: false,
        },
      ],
      [
        'Ministry Membership from another Church is excluded',
        {
          volunteerId,
          ministryMemberships: [
            membership({ churchId: otherChurchId, accessLevel: 'leader' }),
          ],
        },
        {
          isChurchAdmin: false,
          ledMinistries: [],
          hasVolunteerMembership: false,
        },
      ],
      [
        'missing Church Membership grants nothing',
        {
          churchMembership: null,
          volunteerId,
          ministryMemberships: [membership({ accessLevel: 'leader' })],
        },
        {
          isChurchAdmin: false,
          ledMinistries: [],
          hasVolunteerMembership: false,
        },
      ],
      [
        'stale Church Membership grants nothing',
        {
          churchMembership: { churchId: otherChurchId, accessRoles: ['admin'] },
          volunteerId,
          ministryMemberships: [membership({ accessLevel: 'leader' })],
        },
        {
          isChurchAdmin: false,
          ledMinistries: [],
          hasVolunteerMembership: false,
        },
      ],
    ];

    it.each(cases)('%s', async (_name, actor, expected) => {
      actorRepository.resolveActor.mockResolvedValue({
        ...memberActor(),
        ...actor,
      });
      ministryRepository.getById.mockResolvedValue({ name: 'Worship' });
      await expect(
        createManager().resolveCallerCapabilities({ churchId, userId }),
      ).resolves.toEqual({ churchId, ...expected });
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
      churchMembership: { churchId: otherChurchId, accessRoles: [] },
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
