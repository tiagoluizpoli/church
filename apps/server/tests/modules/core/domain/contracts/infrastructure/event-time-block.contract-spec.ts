import { NotFoundError } from '@lunalabs/building-blocks';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { EventTimeBlockRepository } from '@/modules/core/domain/contracts/infrastructure/event-time-block.repository';

export function runEventTimeBlockRepositoryContractTests(
  factory: () => Promise<EventTimeBlockRepository>,
  cleanup: () => Promise<void>,
) {
  describe('EventTimeBlockRepository Contract', () => {
    let repo: EventTimeBlockRepository;

    beforeEach(async () => {
      repo = await factory();
    });

    afterEach(async () => {
      await cleanup();
    });

    it('should retrieve an event time block by ID', async () => {
      const found = await repo.getById({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventTimeBlockId:
          '77777777-7777-7777-7777-777777777771' as EventTimeBlockId,
      });
      expect(found).toBeDefined();
      expect(found.id).toBe('77777777-7777-7777-7777-777777777771');
    });

    it('should throw NotFoundError if event time block is not found by ID', async () => {
      await expect(
        repo.getById({
          churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
          eventTimeBlockId: 'non-existent' as EventTimeBlockId,
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should list event time blocks by event', async () => {
      const list = await repo.listByEvent({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventId: '66666666-6666-6666-6666-666666666661' as EventId,
      });
      expect(list.length).toBe(1);
      expect(list[0]?.id).toBe('77777777-7777-7777-7777-777777777771');
    });

    it('should delete event time blocks by event', async () => {
      await repo.deleteByEvent({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventId: '66666666-6666-6666-6666-666666666661' as EventId,
      });
      const list = await repo.listByEvent({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventId: '66666666-6666-6666-6666-666666666661' as EventId,
      });
      expect(list.length).toBe(0);
    });
  });
}
