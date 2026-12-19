import { DomainError } from '@lunalabs/building-blocks';
import { describe, expect, it, vi } from 'vitest';
import { DbMinistryMembershipManager } from '@/modules/core/application/db-ministry-membership-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IMinistryMembershipChange } from '@/modules/core/domain/contracts/application/ministry-membership-change';

const CHURCH_ID = ChurchId.from('00000000-0000-4000-8000-000000000001');
const MINISTRY_ID = MinistryId.from('00000000-0000-4000-8000-000000000002');
const ACTOR_ID = UserId.from('actor');
const SUBJECT_ID = UserId.from('subject');
const VOLUNTEER_ID = VolunteerId.from('00000000-0000-4000-8000-000000000003');
const MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000004';
const ROLE_A = RoleId.from('00000000-0000-4000-8000-00000000000a');
const ROLE_B = RoleId.from('00000000-0000-4000-8000-00000000000b');
const UNDO_KEY = UndoKey.from('00000000-0000-4000-8000-000000000005');
const window = { undoKey: UNDO_KEY, endsAt: { epochMilliseconds: 1 } };

class SchedulingRefusal extends DomainError {
  readonly code = 'SCHEDULING_REFUSAL';
}

const target = {
  memberId: 'member',
  membershipId: MEMBERSHIP_ID,
  subjectUserId: SUBJECT_ID,
  volunteerId: VOLUNTEER_ID,
  ministryId: MINISTRY_ID,
  ministryAccessLevel: 'volunteer' as const,
  status: 'active' as const,
  roleIds: [ROLE_A, ROLE_B],
};

function harness({ modulesOn = ['scheduling'] } = {}) {
  const answer = {
    module: 'scheduling',
    lock: vi.fn().mockResolvedValue(undefined),
    guard: vi.fn().mockResolvedValue(undefined),
    apply: vi.fn().mockResolvedValue({ audit: {}, notice: {} }),
    undo: vi.fn().mockResolvedValue({}),
    previewTransferredEnd: vi.fn().mockResolvedValue([]),
  } satisfies IMinistryMembershipChange;
  const membershipRepository = {
    lockTarget: vi.fn().mockResolvedValue(target),
    findMinistryId: vi.fn().mockResolvedValue(MINISTRY_ID),
    listRoles: vi.fn().mockResolvedValue([
      { id: ROLE_A, name: 'A', archived: false },
      { id: ROLE_B, name: 'B', archived: false },
    ]),
    applyRoles: vi.fn(),
    saveRoles: vi.fn(),
    lockAddTarget: vi.fn().mockResolvedValue({
      memberId: 'member',
      subjectUserId: SUBJECT_ID,
      volunteerId: VOLUNTEER_ID,
      ministryId: MINISTRY_ID,
      ministryName: 'Louvor',
      volunteersInAnotherChurch: false,
      alreadyMember: false,
    }),
    addMembership: vi.fn().mockResolvedValue(MEMBERSHIP_ID),
    saveAdd: vi.fn(),
    lockUndoAddTarget: vi.fn().mockResolvedValue({
      ...target,
      undo: { window, actorId: ACTOR_ID, removesVolunteer: false },
    }),
    findAddFacts: vi.fn(),
    removeUndoneAdd: vi.fn(),
  };
  const notifications = { enqueue: vi.fn() };
  const manager = new DbMinistryMembershipManager({
    authorityManager: {
      decideManageMinistryMembership: vi
        .fn()
        .mockResolvedValue({ allowed: true }),
    } as never,
    churchAccessRepository: { lockChurch: vi.fn() } as never,
    membershipRepository: membershipRepository as never,
    roleRepository: {
      lockActiveForUse: vi
        .fn()
        .mockImplementation(async ({ roleIds }) => roleIds),
    } as never,
    churchModuleRepository: { listOn: async () => modulesOn },
    membershipChanges: [answer],
    notifications,
    undoWindows: {
      start: vi.fn().mockReturnValue(window),
      cancel: vi.fn(),
    } as never,
    unitOfWork: { run: (work: (tx: never) => unknown) => work({} as never) },
  } as never);
  return { answer, membershipRepository, notifications, manager };
}

describe('DbMinistryMembershipManager with a Ministry Membership change answer', () => {
  it("stops a Role change at the answer's refusal, before any write", async () => {
    const { answer, membershipRepository, manager } = harness();
    const refusal = new SchedulingRefusal('needed upstream');
    answer.guard.mockResolvedValue(refusal);

    await expect(
      manager.setMinistryRoles({
        churchId: CHURCH_ID,
        actorId: ACTOR_ID,
        memberId: 'member',
        membershipId: MEMBERSHIP_ID,
        roleIds: [ROLE_A],
      }),
    ).rejects.toBe(refusal);

    expect(answer.guard).toHaveBeenCalledWith(
      expect.objectContaining({
        volunteerId: VOLUNTEER_ID,
        ministryId: MINISTRY_ID,
        loss: { kind: 'roles', roleIds: [ROLE_B] },
      }),
    );
    expect(membershipRepository.applyRoles).not.toHaveBeenCalled();
    expect(answer.apply).not.toHaveBeenCalled();
  });

  it("stores an add's audit facts and sends its notice facts as the answer gave them", async () => {
    const { answer, membershipRepository, notifications, manager } = harness();
    const audit = { opaque: [{ anything: 'kept as given' }] };
    const notice = {
      openChecks: [
        {
          cycleId: '00000000-0000-4000-8000-0000000000c1',
          cycleName: 'Março',
          checkId: '00000000-0000-4000-8000-0000000000c2',
        },
      ],
    };
    answer.apply.mockResolvedValue({ audit, notice });

    await manager.addToMinistry({
      churchId: CHURCH_ID,
      actorId: ACTOR_ID,
      memberId: 'member',
      ministryId: MINISTRY_ID,
      accessLevel: 'volunteer',
      roleIds: [ROLE_A],
    });

    expect(answer.lock).toHaveBeenCalledWith(
      expect.objectContaining({ churchId: CHURCH_ID, ministryId: MINISTRY_ID }),
    );
    expect(answer.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        membership: {
          membershipId: MEMBERSHIP_ID,
          ministryId: MINISTRY_ID,
          subjectUserId: SUBJECT_ID,
        },
        change: { kind: 'started' },
      }),
    );
    expect(membershipRepository.saveAdd).toHaveBeenCalledWith(
      expect.objectContaining({ facts: audit }),
    );
    expect(notifications.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'ministry_added',
        data: {
          membershipId: MEMBERSHIP_ID,
          ministryId: MINISTRY_ID,
          actorId: ACTOR_ID,
          ...notice,
        },
      }),
    );
  });

  it("keeps an add's audit facts and leaves its notice facts out while the Module is off", async () => {
    const { answer, membershipRepository, notifications, manager } = harness({
      modulesOn: [],
    });
    const audit = { opaque: [{ anything: 'kept as given' }] };
    answer.apply.mockResolvedValue({ audit, notice: { openChecks: [{}] } });

    await manager.addToMinistry({
      churchId: CHURCH_ID,
      actorId: ACTOR_ID,
      memberId: 'member',
      ministryId: MINISTRY_ID,
      accessLevel: 'volunteer',
      roleIds: [ROLE_A],
    });

    expect(membershipRepository.saveAdd).toHaveBeenCalledWith(
      expect.objectContaining({ facts: audit }),
    );
    expect(notifications.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          membershipId: MEMBERSHIP_ID,
          ministryId: MINISTRY_ID,
          actorId: ACTOR_ID,
        },
      }),
    );
  });

  it("hands an undone add's stored facts back to the answer and audits what it returns", async () => {
    const { answer, membershipRepository, manager } = harness();
    const stored = { opaque: [{ anything: 'kept as given' }] };
    const undone = { restored: ['as given'] };
    membershipRepository.findAddFacts.mockResolvedValue(stored);
    answer.undo.mockResolvedValue(undone);

    await manager.undoAdd({
      churchId: CHURCH_ID,
      actorId: ACTOR_ID,
      ministryId: MINISTRY_ID,
      membershipId: MEMBERSHIP_ID,
      undoKey: UNDO_KEY,
    });

    expect(answer.guard).toHaveBeenCalledWith(
      expect.objectContaining({ loss: { kind: 'membership' } }),
    );
    expect(answer.undo).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: MEMBERSHIP_ID, facts: stored }),
    );
    expect(membershipRepository.removeUndoneAdd).toHaveBeenCalledWith(
      expect.objectContaining({ facts: undone }),
    );
  });
});
