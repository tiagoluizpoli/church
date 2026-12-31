import { describe, expect, it, vi } from 'vitest';
import { DbEventTemplateManager } from '@/modules/core/application/db-event-template-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import type { EventTemplateRepository } from '@/modules/core/domain/contracts/infrastructure/event-template.repository';
import type { EventTemplate } from '@/modules/core/domain/entities/event-template';
import { DuplicateTemplateBlockLabelError } from '@/modules/core/domain/errors/duplicate-template-block-label';
import { InvalidTimeRangeError } from '@/modules/core/domain/errors/invalid-time-range';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

describe('DbEventTemplateManager', () => {
  const churchId = ChurchId.from('church-1');
  const templateId = EventTemplateId.from('template-1');
  const template = { id: templateId } as EventTemplate;

  function createRepository(): EventTemplateRepository {
    return {
      create: vi.fn().mockResolvedValue(template),
      update: vi.fn().mockResolvedValue(template),
      delete: vi.fn().mockResolvedValue(undefined),
      list: vi.fn().mockResolvedValue([template]),
      getById: vi.fn().mockResolvedValue(template),
      getByIds: vi.fn().mockResolvedValue([template]),
      getUsage: vi.fn(),
    };
  }

  const unitOfWork = {
    run: vi.fn((work: (tx: unknown) => Promise<unknown>) => work('tx')),
  } as unknown as UnitOfWork;

  function createManager(repository: EventTemplateRepository) {
    return new DbEventTemplateManager({
      templateRepository: repository,
      precedenceRepository: {
        listByTemplate: vi.fn().mockResolvedValue([]),
        save: vi.fn().mockResolvedValue(undefined),
        delete: vi.fn().mockResolvedValue(undefined),
        update: vi.fn(),
      },
      unitOfWork,
    });
  }

  it('creates inside one transaction, ordering blocks by start time with stable ties', async () => {
    const repository = createRepository();

    const result = await createManager(repository).createTemplate({
      churchId,
      name: 'Sunday Service',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        { label: 'Late', startTime: '11:00', endTime: '12:00' },
        { label: 'Tie A', startTime: '09:00', endTime: '10:00' },
        { label: 'Tie B', startTime: '09:00', endTime: '09:30' },
      ],
    });

    expect(result).toBe(template);
    expect(repository.create).toHaveBeenCalledWith({
      churchId,
      name: 'Sunday Service',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          label: 'Tie A',
          startTime: '09:00',
          endTime: '10:00',
          order: 0,
          isPublic: false,
          place: null,
          placeAddressId: null,
        },
        {
          label: 'Tie B',
          startTime: '09:00',
          endTime: '09:30',
          order: 1,
          isPublic: false,
          place: null,
          placeAddressId: null,
        },
        {
          label: 'Late',
          startTime: '11:00',
          endTime: '12:00',
          order: 2,
          isPublic: false,
          place: null,
          placeAddressId: null,
        },
      ],
      tx: 'tx',
    });
  });

  it('refuses equal endpoints and case-insensitive duplicate labels without writing', async () => {
    const repository = createRepository();
    const manager = createManager(repository);

    await expect(
      manager.createTemplate({
        churchId,
        name: 'X',
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [{ label: 'A', startTime: '09:00', endTime: '09:00' }],
      }),
    ).rejects.toThrow(InvalidTimeRangeError);
    await expect(
      manager.createTemplate({
        churchId,
        name: 'X',
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [
          { label: 'Welcome', startTime: '09:00', endTime: '10:00' },
          { label: 'welcome', startTime: '10:00', endTime: '11:00' },
        ],
      }),
    ).rejects.toThrow(DuplicateTemplateBlockLabelError);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('accepts overnight blocks and applies the same rules on update', async () => {
    const repository = createRepository();

    await createManager(repository).updateTemplate({
      churchId,
      templateId,
      name: 'Vigil',
      recurrence: { kind: 'weekly', weekdays: [3] },
      blocks: [{ label: 'Watch', startTime: '22:00', endTime: '02:00' }],
    });

    expect(repository.update).toHaveBeenCalledWith({
      churchId,
      templateId,
      name: 'Vigil',
      recurrence: { kind: 'weekly', weekdays: [3] },
      blocks: [
        {
          label: 'Watch',
          startTime: '22:00',
          endTime: '02:00',
          order: 0,
          isPublic: false,
          place: null,
          placeAddressId: null,
        },
      ],
      tx: 'tx',
    });
  });

  it('delegates deleteTemplate to the repository', async () => {
    const repository = createRepository();
    const manager = createManager(repository);

    await manager.deleteTemplate({ churchId, templateId });

    expect(repository.delete).toHaveBeenCalledWith({ churchId, templateId });
  });

  it('delegates listTemplates to the repository', async () => {
    const repository = createRepository();
    const manager = createManager(repository);

    const result = await manager.listTemplates({ churchId });

    expect(result).toEqual([template]);
    expect(repository.list).toHaveBeenCalledWith({ churchId });
  });
});
