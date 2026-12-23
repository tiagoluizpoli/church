import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import type { AuthorityActor } from '@/modules/core/domain/authority/types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';

const churchId = 'chu_home' as ChurchId;
const otherChurchId = 'chu_other' as ChurchId;
const userId = 'usr_1' as UserId;
const volunteerId = 'vol_1' as VolunteerId;

interface ActorWithMembershipInput {
  churchId: ChurchId;
  accessLevel: 'member' | 'admin';
  volunteerId?: VolunteerId | null;
}

function actorWithMembership(input: ActorWithMembershipInput): AuthorityActor {
  return {
    userId,
    volunteerId: input.volunteerId ?? null,
    activeChurchId: input.churchId,
    churchMembership: churchMembershipFact({
      churchId: input.churchId,
      memberId: 'member_1',
      accessRoles: input.accessLevel === 'admin' ? ['admin'] : [],
      modulesOn: ['scheduling'],
    }),
    ministryMemberships: [],
  };
}

function actorWithoutMembership(activeChurchId: ChurchId): AuthorityActor {
  return {
    userId,
    volunteerId: null,
    activeChurchId,
    churchMembership: null,
    ministryMemberships: [],
  };
}

const actorRepository = { resolveActor: vi.fn() };
const membershipRepository = { listByUserId: vi.fn(), touchOpened: vi.fn() };
const churchRepository = { getById: vi.fn() };
const unitOfWork = { runWith: vi.fn() };
const FAKE_TX = { brand: 'fake-tx' } as never;

function createResolver(): DbActiveChurchResolver {
  return new DbActiveChurchResolver({
    actorRepository: actorRepository as never,
    membershipRepository: membershipRepository as never,
    churchRepository: churchRepository as never,
    unitOfWork: unitOfWork as never,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  // `runWith` executes its callback against one shared fake transaction — proves
  // the caller threads that same `tx` through every repository call it makes
  // inside the callback, the way `repeatable read` requires for one snapshot.
  unitOfWork.runWith.mockImplementation(
    ({ work }: { work: (tx: unknown) => unknown }) => work(FAKE_TX),
  );
});

describe('DbActiveChurchResolver', () => {
  it('resolves against the session active organization, revalidating Church Membership', async () => {
    const resolver = createResolver();
    actorRepository.resolveActor.mockResolvedValueOnce(
      actorWithMembership({ churchId, accessLevel: 'admin', volunteerId }),
    );

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: churchId,
    });

    expect(result).toEqual({
      status: 'resolved',
      churchId,
      volunteerId,
      actor: actorWithMembership({
        churchId,
        accessLevel: 'admin',
        volunteerId,
      }),
      autoSelected: false,
    });
    expect(actorRepository.resolveActor).toHaveBeenCalledWith({
      userId,
      activeChurchId: churchId,
    });
    expect(membershipRepository.listByUserId).not.toHaveBeenCalled();
  });

  it('marks a Volunteer serving only when an active Ministry Membership in this Church backs the profile', async () => {
    const resolver = createResolver();
    actorRepository.resolveActor.mockResolvedValueOnce({
      ...actorWithMembership({ churchId, accessLevel: 'member', volunteerId }),
      ministryMemberships: [
        {
          churchId,
          ministryId: 'min_1',
          accessLevel: 'member',
          qualifiedRoleIds: [],
        },
      ],
    });

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: churchId,
    });

    expect(result).toMatchObject({
      status: 'resolved',
      volunteerId,
    });
  });

  it('shows the selector with a removal notice when the session names a Church the User was removed from and several Memberships remain', async () => {
    const resolver = createResolver();
    actorRepository.resolveActor.mockResolvedValueOnce(
      actorWithoutMembership(churchId),
    );
    churchRepository.getById.mockResolvedValueOnce({
      name: 'Former Home Church',
    } as never);
    membershipRepository.listByUserId.mockResolvedValueOnce([
      { churchId: otherChurchId, accessLevel: 'member' },
      { churchId: 'chu_third' as ChurchId, accessLevel: 'admin' },
    ]);

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: churchId,
    });

    expect(result).toEqual({
      status: 'selection_required',
      membershipRemovedFrom: 'Former Home Church',
    });
    expect(churchRepository.getById).toHaveBeenCalledWith({ id: churchId });
  });

  it('auto-selects the one remaining Church with a removal notice when the session names a Church the User was removed from', async () => {
    const resolver = createResolver();
    actorRepository.resolveActor
      .mockResolvedValueOnce(actorWithoutMembership(churchId))
      .mockResolvedValueOnce(
        actorWithMembership({ churchId: otherChurchId, accessLevel: 'member' }),
      );
    churchRepository.getById.mockResolvedValueOnce({
      name: 'Former Home Church',
    } as never);
    membershipRepository.listByUserId.mockResolvedValueOnce([
      { churchId: otherChurchId, accessLevel: 'member' },
    ]);

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: churchId,
    });

    expect(result).toEqual({
      status: 'resolved',
      churchId: otherChurchId,
      volunteerId: null,
      actor: actorWithMembership({
        churchId: otherChurchId,
        accessLevel: 'member',
      }),
      autoSelected: true,
      membershipRemovedFrom: 'Former Home Church',
    });
    // After commit, outside the snapshot transaction.
    expect(membershipRepository.touchOpened).toHaveBeenCalledWith({
      userId,
      churchId: otherChurchId,
    });
  });

  it('shows a removal notice on the no-access outcome when the session names a Church the User was removed from and none remain', async () => {
    const resolver = createResolver();
    actorRepository.resolveActor.mockResolvedValueOnce(
      actorWithoutMembership(churchId),
    );
    churchRepository.getById.mockResolvedValueOnce({
      name: 'Former Home Church',
    } as never);
    membershipRepository.listByUserId.mockResolvedValueOnce([]);

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: churchId,
    });

    expect(result).toEqual({
      status: 'no_membership',
      membershipRemovedFrom: 'Former Home Church',
    });
  });

  it('auto-selects the one Church when the session has none active and exactly one Membership exists, inside one repeatable-read transaction', async () => {
    const resolver = createResolver();
    membershipRepository.listByUserId.mockResolvedValueOnce([
      { churchId, accessLevel: 'member' },
    ]);
    actorRepository.resolveActor.mockResolvedValueOnce(
      actorWithMembership({ churchId, accessLevel: 'member' }),
    );

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: null,
    });

    expect(result).toEqual({
      status: 'resolved',
      churchId,
      volunteerId: null,
      actor: actorWithMembership({ churchId, accessLevel: 'member' }),
      autoSelected: true,
    });
    expect(unitOfWork.runWith).toHaveBeenCalledWith({
      work: expect.any(Function),
      isolationLevel: 'repeatable read',
    });
    expect(membershipRepository.listByUserId).toHaveBeenCalledWith({
      userId,
      tx: FAKE_TX,
    });
    expect(actorRepository.resolveActor).toHaveBeenCalledWith({
      userId,
      activeChurchId: churchId,
      tx: FAKE_TX,
    });
    // After commit, outside the snapshot transaction.
    expect(membershipRepository.touchOpened).toHaveBeenCalledWith({
      userId,
      churchId,
    });
  });

  it('does not touch "last opened" when resolving against an already-active Church on every scoped request', async () => {
    const resolver = createResolver();
    actorRepository.resolveActor.mockResolvedValueOnce(
      actorWithMembership({ churchId, accessLevel: 'admin', volunteerId }),
    );

    await resolver.resolve({ userId, activeOrganizationId: churchId });

    expect(membershipRepository.touchOpened).not.toHaveBeenCalled();
  });

  it('requires selection when the session has no active Church and several Memberships exist', async () => {
    const resolver = createResolver();
    membershipRepository.listByUserId.mockResolvedValueOnce([
      { churchId, accessLevel: 'member' },
      { churchId: otherChurchId, accessLevel: 'admin' },
    ]);

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: null,
    });

    expect(result).toEqual({ status: 'selection_required' });
    expect(actorRepository.resolveActor).not.toHaveBeenCalled();
  });

  it('denies when the session has no active Church and no Membership exists', async () => {
    const resolver = createResolver();
    membershipRepository.listByUserId.mockResolvedValueOnce([]);

    const result = await resolver.resolve({
      userId,
      activeOrganizationId: null,
    });

    expect(result).toEqual({ status: 'no_membership' });
    expect(actorRepository.resolveActor).not.toHaveBeenCalled();
  });
});
