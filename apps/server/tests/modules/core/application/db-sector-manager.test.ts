import { describe, expect, it, vi } from 'vitest';
import { DbSectorManager } from '@/modules/core/application/db-sector-manager';
import type {
  ArchiveBlocker,
  RemovableArchiveUse,
} from '@/modules/core/domain/archive-blockers';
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

function sectorManager(
  archiveBlockerAnswers: ArchiveBlockerAnswer[],
  modulesOn: string[] = ['scheduling'],
) {
  const tx = createTransactionContextFake();
  const sectorRepository = createSectorRepositoryFake();
  const manager = new DbSectorManager({
    ministryRepository: createMinistryRepositoryFake(),
    sectorRepository,
    unitOfWork: createUnitOfWorkFake({ tx }),
    archiveBlockerAnswers,
    churchModuleRepository: { listOn: vi.fn(async () => modulesOn) } as never,
    churchAccessRepository: { lockChurch: vi.fn() } as never,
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

  it('tells each answer whether its own Module is on', async () => {
    const on = answer([]);
    const off = answer([], { module: 'kids' });
    const { manager } = sectorManager([on, off]);

    await manager.archive({ ...scope, sectorId: 'item' as never });

    expect(on.listSectorArchiveBlockers).toHaveBeenCalledWith(
      expect.objectContaining({ moduleOn: true }),
    );
    expect(off.listSectorArchiveBlockers).toHaveBeenCalledWith(
      expect.objectContaining({ moduleOn: false }),
    );
  });

  it('refuses removable uses without the confirmation, removing nothing', async () => {
    const removing = answer([], { removable: [worship] });
    const { manager, sectorRepository } = sectorManager(
      [answer([]), removing],
      [],
    );

    const error = await manager
      .archive({ ...scope, sectorId: 'item' as never })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SectorInUseError);
    expect((error as SectorInUseError).blockers).toEqual([]);
    expect((error as SectorInUseError).removable).toEqual([worship]);
    expect(removing.removeSectorUses).not.toHaveBeenCalled();
    expect(sectorRepository.markArchived).not.toHaveBeenCalled();
  });

  it('removes through the answers that had removable uses, then archives, when confirmed', async () => {
    const untouched = answer([]);
    const removing = answer([], { removable: [worship] });
    const { manager, sectorRepository, tx } = sectorManager(
      [untouched, removing],
      [],
    );

    await manager.archive({
      ...scope,
      sectorId: 'item' as never,
      confirmRemoval: true,
    });

    expect(removing.removeSectorUses).toHaveBeenCalledWith({
      churchId: 'church',
      sectorId: 'item',
      tx,
    });
    expect(untouched.removeSectorUses).not.toHaveBeenCalled();
    expect(sectorRepository.markArchived).toHaveBeenCalledOnce();
    const [removed] = removing.removeSectorUses.mock.invocationCallOrder;
    const [archived] = sectorRepository.markArchived.mock.invocationCallOrder;
    expect(removed).toBeLessThan(archived ?? 0);
  });

  it('refuses with only the blockers when an answer blocks too, removing nothing even confirmed', async () => {
    const removing = answer([], { removable: [worship] });
    const { manager, sectorRepository } = sectorManager(
      [answer([requirement]), removing],
      [],
    );

    const error = await manager
      .archive({ ...scope, sectorId: 'item' as never, confirmRemoval: true })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SectorInUseError);
    expect((error as SectorInUseError).blockers).toEqual([requirement]);
    expect((error as SectorInUseError).removable).toEqual([]);
    expect(removing.removeSectorUses).not.toHaveBeenCalled();
    expect(sectorRepository.markArchived).not.toHaveBeenCalled();
  });
});
