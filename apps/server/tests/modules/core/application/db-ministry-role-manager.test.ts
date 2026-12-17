import { describe, expect, it, vi } from 'vitest';
import { DbMinistryRoleManager } from '@/modules/core/application/db-ministry-role-manager';
import type { ArchiveBlocker } from '@/modules/core/domain/archive-blockers';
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

const requirement: ArchiveBlocker = {
  kind: 'requirement',
  ministryId: 'ministry',
  ministryName: 'Worship',
  cycleId: 'cycle',
  cycleName: 'Advent',
  eventId: 'event',
  eventTimeBlockId: 'block',
};

function answer(blockers: ArchiveBlocker[]): ArchiveBlockerAnswer {
  return {
    listRoleArchiveBlockers: vi.fn(async () => blockers),
    listSectorArchiveBlockers: vi.fn(async () => blockers),
  };
}

function roleManager(archiveBlockerAnswers: ArchiveBlockerAnswer[]) {
  const tx = createTransactionContextFake();
  const ministryRepository = createMinistryRepositoryFake();
  ministryRepository.getById.mockResolvedValue({ deletedAt: null } as never);
  const roleRepository = createRoleRepositoryFake();
  const manager = new DbMinistryRoleManager({
    ministryRepository,
    roleRepository,
    unitOfWork: createUnitOfWorkFake({ tx }),
    archiveBlockerAnswers,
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
});
