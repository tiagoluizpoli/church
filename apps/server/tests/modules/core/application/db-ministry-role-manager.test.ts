import { describe, expect, it, vi } from 'vitest';
import { DbMinistryRoleManager } from '@/modules/core/application/db-ministry-role-manager';
import type {
  ArchiveBlocker,
  RemovableArchiveUse,
} from '@/modules/core/domain/archive-blockers';
import type { ArchiveBlockerAnswer } from '@/modules/core/domain/contracts/infrastructure/archive-blocker-answer';
import { RoleInUseError } from '@/modules/core/domain/errors/role-in-use';
import {
  createMinistryRepositoryFake,
  createRoleRepositoryFake,
  createTransactionContextFake,
  createUnitOfWorkFake,
} from '@/tests/test-support/repository-contract-fakes';

const scope = {
  churchId: 'church' as never,
  ministryId: 'ministry' as never,
};

function usualSetup(templateTimeBlockId: string): ArchiveBlocker {
  return {
    kind: 'usual_setup',
    ministryId: 'ministry',
    ministryName: 'Worship',
    templateTimeBlockId,
  };
}

interface AnswerOptions {
  module?: string;
  removable?: RemovableArchiveUse[];
}

const worship: RemovableArchiveUse = {
  ministryId: 'ministry',
  ministryName: 'Worship',
};

const requirement: ArchiveBlocker = {
  kind: 'requirement',
  ministryId: 'ministry',
  ministryName: 'Worship',
  cycleId: 'cycle',
  cycleName: 'Advent',
  eventId: 'event',
  eventTimeBlockId: 'block',
};

function answer(
  blockers: ArchiveBlocker[],
  { module = 'scheduling', removable = [] }: AnswerOptions = {},
) {
  const uses = async () => ({ blockers, removable });
  return {
    module,
    listRoleArchiveBlockers: vi.fn(uses),
    listSectorArchiveBlockers: vi.fn(uses),
    removeRoleUses: vi.fn(async () => undefined),
    removeSectorUses: vi.fn(async () => undefined),
  } satisfies ArchiveBlockerAnswer;
}

function roleManager(
  archiveBlockerAnswers: ArchiveBlockerAnswer[],
  modulesOn: string[] = ['scheduling'],
) {
  const tx = createTransactionContextFake();
  const ministryRepository = createMinistryRepositoryFake();
  ministryRepository.getById.mockResolvedValue({ deletedAt: null } as never);
  const roleRepository = createRoleRepositoryFake();
  const manager = new DbMinistryRoleManager({
    ministryRepository,
    roleRepository,
    unitOfWork: createUnitOfWorkFake({ tx }),
    archiveBlockerAnswers,
    churchModuleRepository: { listOn: vi.fn(async () => modulesOn) } as never,
    churchAccessRepository: { lockChurch: vi.fn() } as never,
  });
  return { manager, roleRepository, tx };
}

describe('Role archive blockers extension point', () => {
  it('refuses with every answer’s blockers, combined in answer order', async () => {
    const first = answer([requirement]);
    const { manager, roleRepository, tx } = roleManager([
      first,
      answer([usualSetup('second')]),
    ]);

    const refusal = manager
      .archive({ ...scope, roleId: 'role' as never })
      .catch((error: unknown) => error);

    const error = await refusal;
    expect(error).toBeInstanceOf(RoleInUseError);
    expect((error as RoleInUseError).blockers).toEqual([
      requirement,
      usualSetup('second'),
    ]);
    expect(first.listRoleArchiveBlockers).toHaveBeenCalledWith(
      expect.objectContaining({ churchId: 'church', roleId: 'role', tx }),
    );
    expect(roleRepository.archive).not.toHaveBeenCalled();
  });

  it('refuses when only one answer has a blocker', async () => {
    const { manager, roleRepository } = roleManager([
      answer([]),
      answer([usualSetup('only')]),
    ]);

    await expect(
      manager.archive({ ...scope, roleId: 'role' as never }),
    ).rejects.toBeInstanceOf(RoleInUseError);
    expect(roleRepository.archive).not.toHaveBeenCalled();
  });

  it('archives when no answer has a blocker', async () => {
    const { manager, roleRepository } = roleManager([answer([]), answer([])]);

    await manager.archive({ ...scope, roleId: 'role' as never });

    expect(roleRepository.archive).toHaveBeenCalledOnce();
  });

  it('tells each answer whether its own Module is on', async () => {
    const on = answer([]);
    const off = answer([], { module: 'kids' });
    const { manager } = roleManager([on, off]);

    await manager.archive({ ...scope, roleId: 'item' as never });

    expect(on.listRoleArchiveBlockers).toHaveBeenCalledWith(
      expect.objectContaining({ moduleOn: true }),
    );
    expect(off.listRoleArchiveBlockers).toHaveBeenCalledWith(
      expect.objectContaining({ moduleOn: false }),
    );
  });

  it('refuses removable uses without the confirmation, removing nothing', async () => {
    const removing = answer([], { removable: [worship] });
    const { manager, roleRepository } = roleManager([answer([]), removing], []);

    const error = await manager
      .archive({ ...scope, roleId: 'item' as never })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RoleInUseError);
    expect((error as RoleInUseError).blockers).toEqual([]);
    expect((error as RoleInUseError).removable).toEqual([worship]);
    expect(removing.removeRoleUses).not.toHaveBeenCalled();
    expect(roleRepository.archive).not.toHaveBeenCalled();
  });

  it('removes through the answers that had removable uses, then archives, when confirmed', async () => {
    const untouched = answer([]);
    const removing = answer([], { removable: [worship] });
    const { manager, roleRepository, tx } = roleManager(
      [untouched, removing],
      [],
    );

    await manager.archive({
      ...scope,
      roleId: 'item' as never,
      confirmRemoval: true,
    });

    expect(removing.removeRoleUses).toHaveBeenCalledWith({
      churchId: 'church',
      roleId: 'item',
      tx,
    });
    expect(untouched.removeRoleUses).not.toHaveBeenCalled();
    expect(roleRepository.archive).toHaveBeenCalledOnce();
    const [removed] = removing.removeRoleUses.mock.invocationCallOrder;
    const [archived] = roleRepository.archive.mock.invocationCallOrder;
    expect(removed).toBeLessThan(archived ?? 0);
  });

  it('refuses with only the blockers when an answer blocks too, removing nothing even confirmed', async () => {
    const removing = answer([], { removable: [worship] });
    const { manager, roleRepository } = roleManager(
      [answer([requirement]), removing],
      [],
    );

    const error = await manager
      .archive({ ...scope, roleId: 'item' as never, confirmRemoval: true })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RoleInUseError);
    expect((error as RoleInUseError).blockers).toEqual([requirement]);
    expect((error as RoleInUseError).removable).toEqual([]);
    expect(removing.removeRoleUses).not.toHaveBeenCalled();
    expect(roleRepository.archive).not.toHaveBeenCalled();
  });
});
