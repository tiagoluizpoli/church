import { NotFoundError } from '@lunalabs/building-blocks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DbAuthorityManager } from '@/application/db-authority-manager';
import type {
  AuthorityActor,
  MinistryMembershipFact,
} from '@/domain/authority/types';
import type {
  ChurchId,
  EventId,
  EventTimeBlockId,
  MinistryId,
  MinistryParticipationId,
  ShiftId,
  UserId,
} from '@/domain/branded-ids';

const churchId = 'chu_home' as ChurchId;
const otherChurchId = 'chu_other' as ChurchId;
const ministryId = 'min_worship' as MinistryId;
const userId = 'usr_1' as UserId;

function adminActor(): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId: churchId,
    churchMembership: { churchId, accessLevel: 'admin' },
    ministryMemberships: [],
  };
}

function memberActor(): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId: churchId,
    churchMembership: { churchId, accessLevel: 'member' },
    ministryMemberships: [],
  };
}

function ministryLeaderActor(): AuthorityActor {
  return {
    userId,
    volunteerId: 'vol_1' as never,
    activeChurchId: churchId,
    churchMembership: { churchId, accessLevel: 'member' },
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

const actorRepository = { resolveActor: vi.fn() };
const scopeRepository = {
  resolveParticipationMinistry: vi.fn(),
  resolveShiftMinistry: vi.fn(),
  listSchedulingScopes: vi.fn(),
};
const eventRepository = { getMinistryId: vi.fn() };
const eventTimeBlockRepository = { getById: vi.fn() };
const ministryRepository = { getById: vi.fn() };

function createManager(): DbAuthorityManager {
  return new DbAuthorityManager({
    actorRepository: actorRepository as never,
    scopeRepository: scopeRepository as never,
    eventRepository: eventRepository as never,
    eventTimeBlockRepository: eventTimeBlockRepository as never,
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

  it('canManageChurch allows a Church admin and denies a plain member', async () => {
    const manager = createManager();

    actorRepository.resolveActor.mockResolvedValueOnce(adminActor());
    await expect(manager.canManageChurch({ churchId, userId })).resolves.toBe(
      true,
    );

    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(manager.canManageChurch({ churchId, userId })).resolves.toBe(
      false,
    );

    expect(actorRepository.resolveActor).toHaveBeenCalledWith({
      userId,
      activeChurchId: churchId,
    });
  });

  it("reuses the request's own caller and reads afresh for any other User or Church", async () => {
    const manager = createManager();
    await expect(
      manager.canManageChurch({ churchId, userId, actor: adminActor() }),
    ).resolves.toBe(true);
    expect(actorRepository.resolveActor).not.toHaveBeenCalled();

    actorRepository.resolveActor.mockResolvedValue(memberActor());
    const otherUser = { ...adminActor(), userId: 'usr_2' as UserId };
    await expect(
      manager.canManageChurch({ churchId, userId, actor: otherUser }),
    ).resolves.toBe(false);
    const otherChurch = { ...adminActor(), activeChurchId: otherChurchId };
    await expect(
      manager.canManageChurch({ churchId, userId, actor: otherChurch }),
    ).resolves.toBe(false);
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
      manager.canManageChurch({ churchId, userId, actor: adminActor(), tx }),
    ).resolves.toBe(false);
    expect(actorRepository.resolveActor).toHaveBeenCalledExactlyOnceWith({
      userId,
      activeChurchId: churchId,
      tx,
    });
  });

  it('decideManageAnyMinistry admits ChurchAdmins and actual leaders, but not plain members', async () => {
    const manager = createManager();

    actorRepository.resolveActor.mockResolvedValueOnce(adminActor());
    await expect(
      manager.decideManageAnyMinistry({ churchId, userId }),
    ).resolves.toEqual({ allowed: true });

    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.decideManageAnyMinistry({ churchId, userId }),
    ).resolves.toEqual({ allowed: true });

    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.decideManageAnyMinistry({ churchId, userId }),
    ).resolves.toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });

  it('canManageMinistry allows the Ministry leader and denies a plain member', async () => {
    const manager = createManager();

    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.canManageMinistry({ churchId, ministryId, userId }),
    ).resolves.toBe(true);

    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.canManageMinistry({ churchId, ministryId, userId }),
    ).resolves.toBe(false);
  });

  it('canManageParticipation resolves the owning Ministry then delegates', async () => {
    const manager = createManager();
    const participationId = 'part_1' as MinistryParticipationId;

    scopeRepository.resolveParticipationMinistry.mockResolvedValueOnce(
      ministryId,
    );
    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.canManageParticipation({ churchId, participationId, userId }),
    ).resolves.toBe(true);
    expect(scopeRepository.resolveParticipationMinistry).toHaveBeenCalledWith({
      churchId,
      participationId,
    });
  });

  it('canManageParticipation denies when the Participation cannot be resolved', async () => {
    const manager = createManager();
    const participationId = 'part_missing' as MinistryParticipationId;

    scopeRepository.resolveParticipationMinistry.mockResolvedValueOnce(null);
    await expect(
      manager.canManageParticipation({ churchId, participationId, userId }),
    ).resolves.toBe(false);
    expect(actorRepository.resolveActor).not.toHaveBeenCalled();
  });

  it('canManageShift resolves the owning Ministry then delegates', async () => {
    const manager = createManager();
    const shiftId = 'shift_1' as ShiftId;

    scopeRepository.resolveShiftMinistry.mockResolvedValueOnce(ministryId);
    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.canManageShift({ churchId, shiftId, userId }),
    ).resolves.toBe(false);
    expect(scopeRepository.resolveShiftMinistry).toHaveBeenCalledWith({
      churchId,
      shiftId,
    });
  });

  it('canManageShift denies when the Shift cannot be resolved', async () => {
    const manager = createManager();
    const shiftId = 'shift_missing' as ShiftId;

    scopeRepository.resolveShiftMinistry.mockResolvedValueOnce(null);
    await expect(
      manager.canManageShift({ churchId, shiftId, userId }),
    ).resolves.toBe(false);
  });

  it('canManageEvent resolves the owning Ministry via EventRepository then delegates', async () => {
    const manager = createManager();
    const eventId = 'evt_1' as EventId;

    eventRepository.getMinistryId.mockResolvedValueOnce(ministryId);
    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.canManageEvent({ churchId, eventId, userId }),
    ).resolves.toBe(true);
    expect(eventRepository.getMinistryId).toHaveBeenCalledWith({
      churchId,
      eventId,
    });
  });

  it('canManageEvent denies for a Ministry owned by a different actor', async () => {
    const manager = createManager();
    const eventId = 'evt_1' as EventId;

    eventRepository.getMinistryId.mockResolvedValueOnce(ministryId);
    actorRepository.resolveActor.mockResolvedValueOnce(memberActor());
    await expect(
      manager.canManageEvent({ churchId, eventId, userId }),
    ).resolves.toBe(false);
  });

  it('canManageEventTimeBlock resolves the owning Event via EventTimeBlockRepository then delegates', async () => {
    const manager = createManager();
    const eventTimeBlockId = 'event_time_block_1' as EventTimeBlockId;
    const eventId = 'evt_1' as EventId;

    eventTimeBlockRepository.getById.mockResolvedValueOnce({ eventId });
    eventRepository.getMinistryId.mockResolvedValueOnce(ministryId);
    actorRepository.resolveActor.mockResolvedValueOnce(ministryLeaderActor());
    await expect(
      manager.canManageEventTimeBlock({ churchId, eventTimeBlockId, userId }),
    ).resolves.toBe(true);
    expect(eventTimeBlockRepository.getById).toHaveBeenCalledWith({
      churchId,
      eventTimeBlockId,
    });
    expect(eventRepository.getMinistryId).toHaveBeenCalledWith({
      churchId,
      eventId,
    });
  });

  it('preserves simultaneous admin, actual leadership and serving capacities without Roles', async () => {
    const manager = createManager();
    const leader = ministryLeaderActor();
    actorRepository.resolveActor.mockResolvedValue({
      ...leader,
      churchMembership: { churchId, accessLevel: 'admin' },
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
          churchMembership: { churchId, accessLevel: 'admin' },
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
          churchMembership: { churchId: otherChurchId, accessLevel: 'admin' },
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
    ministryRepository.getById.mockRejectedValueOnce(
      new NotFoundError('missing'),
    );
    await expect(
      manager.decideManageMinistry({ churchId, ministryId, userId }),
    ).resolves.toEqual({ allowed: false, reason: 'RESOURCE_NOT_FOUND' });
    ministryRepository.getById.mockResolvedValueOnce({ id: ministryId });
    actorRepository.resolveActor.mockResolvedValue(memberActor());
    await expect(
      manager.decideManageMinistry({ churchId, ministryId, userId }),
    ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
    scopeRepository.resolveParticipationMinistry.mockResolvedValueOnce(null);
    await expect(
      manager.decideManageParticipation({
        churchId,
        userId,
        participationId: 'part_missing' as MinistryParticipationId,
      }),
    ).resolves.toEqual({ allowed: false, reason: 'RESOURCE_NOT_FOUND' });
    scopeRepository.resolveShiftMinistry.mockResolvedValueOnce(ministryId);
    await expect(
      manager.decideManageShift({
        churchId,
        userId,
        shiftId: 'shift_hidden' as ShiftId,
      }),
    ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
  });

  it('denies a resource whose resolved Ministry belongs to a different Church', async () => {
    const manager = createManager();

    actorRepository.resolveActor.mockResolvedValueOnce({
      ...ministryLeaderActor(),
      activeChurchId: otherChurchId,
      churchMembership: { churchId: otherChurchId, accessLevel: 'member' },
    });
    await expect(
      manager.canManageMinistry({
        churchId: otherChurchId,
        ministryId,
        userId,
      }),
    ).resolves.toBe(false);
  });
  it('distinguishes missing objects, hidden objects and denied functions through the scope-aware seam', async () => {
    const manager = createManager();
    await expect(
      manager.decideAuthority({
        churchId,
        userId,
        action: 'manage',
        resource: null,
        scope: 'object',
      }),
    ).resolves.toEqual({ allowed: false, reason: 'RESOURCE_NOT_FOUND' });
    actorRepository.resolveActor.mockResolvedValue(memberActor());
    await expect(
      manager.decideAuthority({
        churchId,
        userId,
        action: 'manage',
        resource: { type: 'ministry', churchId, ministryId },
        scope: 'object',
      }),
    ).resolves.toEqual({ allowed: false, reason: 'OUTSIDE_SCOPE' });
    await expect(
      manager.decideAuthority({
        churchId,
        userId,
        action: 'manage',
        resource: { type: 'church', churchId },
        scope: 'function',
      }),
    ).resolves.toEqual({ allowed: false, reason: 'INSUFFICIENT_ACCESS_LEVEL' });
  });
});
