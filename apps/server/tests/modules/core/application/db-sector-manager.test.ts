import { describe, expect, it, vi } from 'vitest';
import { DbSectorManager } from '@/modules/core/application/db-sector-manager';
import type { ArchiveBlocker } from '@/modules/core/domain/archive-blockers';
import type { ArchiveBlockerAnswer } from '@/modules/core/domain/contracts/infrastructure/archive-blocker-answer';
import { SectorInUseError } from '@/modules/core/domain/errors/sector-in-use';
import {
  createMinistryRepositoryFake,
  createSectorRepositoryFake,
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

function sectorManager(archiveBlockerAnswers: ArchiveBlockerAnswer[]) {
  const tx = createTransactionContextFake();
  const sectorRepository = createSectorRepositoryFake();
  const manager = new DbSectorManager({
    ministryRepository: createMinistryRepositoryFake(),
    sectorRepository,
    unitOfWork: createUnitOfWorkFake({ tx }),
    archiveBlockerAnswers,
  });
  return { manager, sectorRepository, tx };
}

describe('Sector archive blockers extension point', () => {
  it('refuses with every answer’s blockers, combined in answer order', async () => {
    const first = answer([requirement]);
    const { manager, sectorRepository, tx } = sectorManager([
      first,
      answer([usualSetup('second')]),
    ]);

    const error = await manager
      .archive({ ...scope, sectorId: 'sector' as never })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SectorInUseError);
    expect((error as SectorInUseError).blockers).toEqual([
      requirement,
      usualSetup('second'),
    ]);
    expect(first.listSectorArchiveBlockers).toHaveBeenCalledWith(
      expect.objectContaining({ churchId: 'church', sectorId: 'sector', tx }),
    );
    expect(sectorRepository.markArchived).not.toHaveBeenCalled();
  });

  it('refuses when only one answer has a blocker', async () => {
    const { manager, sectorRepository } = sectorManager([
      answer([usualSetup('only')]),
      answer([]),
    ]);

    await expect(
      manager.archive({ ...scope, sectorId: 'sector' as never }),
    ).rejects.toBeInstanceOf(SectorInUseError);
    expect(sectorRepository.markArchived).not.toHaveBeenCalled();
  });

  it('archives when no answer has a blocker', async () => {
    const { manager, sectorRepository } = sectorManager([answer([])]);

    await manager.archive({ ...scope, sectorId: 'sector' as never });

    expect(sectorRepository.markArchived).toHaveBeenCalledOnce();
  });
});
