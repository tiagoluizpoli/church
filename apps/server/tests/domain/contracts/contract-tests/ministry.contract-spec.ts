import { NotFoundError } from '@lunalabs/building-blocks';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChurchId, MinistryId } from '@/domain/branded-ids';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';

export function runMinistryRepositoryContractTests(
  factory: () => Promise<MinistryRepository>,
  cleanup: () => Promise<void>,
) {
  describe('MinistryRepository Contract', () => {
    let repo: MinistryRepository;

    beforeEach(async () => {
      repo = await factory();
    });

    afterEach(async () => {
      await cleanup();
    });

    it('should retrieve a ministry by ID', async () => {
      const found = await repo.getById({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        id: '33333333-3333-3333-3333-333333333331' as MinistryId,
      });
      expect(found).toBeDefined();
      expect(found.id).toBe('33333333-3333-3333-3333-333333333331');
      expect(found.churchId).toBe('11111111-1111-1111-1111-111111111111');
    });

    it('should throw NotFoundError when ministry is not found by ID', async () => {
      await expect(
        repo.getById({
          churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
          id: 'non-existent' as MinistryId,
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should throw NotFoundError when tenant isolation is breached', async () => {
      // ministry-1 belongs to church-1, not church-2
      await expect(
        repo.getById({
          churchId: '11111111-1111-1111-1111-111111111112' as ChurchId,
          id: '33333333-3333-3333-3333-333333333331' as MinistryId,
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it('should list ministries in a church alphabetically', async () => {
      const list = await repo.listByChurch({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
      });
      expect(list.length).toBe(2);
      expect(list[0]?.name).toBe('Adult Ministry');
      expect(list[1]?.name).toBe('Youth Ministry');
    });

    it('should retrieve ministry settings', async () => {
      const settings = await repo.getSettings({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        ministryId: '33333333-3333-3333-3333-333333333331' as MinistryId,
      });
      expect(settings).toBeDefined();
    });
  });
}
