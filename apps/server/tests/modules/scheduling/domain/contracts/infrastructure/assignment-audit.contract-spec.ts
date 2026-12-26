import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { AssignmentAuditRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';

export function runAssignmentAuditRepositoryContractTests(
  factory: () => Promise<AssignmentAuditRepository>,
  cleanup: () => Promise<void>,
) {
  describe('AssignmentAuditRepository Contract', () => {
    let repo: AssignmentAuditRepository;

    beforeEach(async () => {
      repo = await factory();
    });

    afterEach(async () => {
      await cleanup();
    });

    it('should create an assignment audit', async () => {
      const created = await repo.create({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        input: {
          assignmentId: '99999999-9999-9999-9999-999999999991' as AssignmentId,
          actorId: '22222222-2222-2222-2222-222222222221' as UserId,
          action: 'status_change',
          reason: 'Test audit creation',
        },
      });

      expect(created).toBeDefined();
      expect(created.id).toBeDefined();
      expect(created.action).toBe('status_change');
    });

    it('should list audits by church newest-first', async () => {
      const list = await repo.listByChurch({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
      });
      expect(list.length).toBeGreaterThanOrEqual(2);
      expect(list[0]?.id).toBe('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2');
    });

    it('should list audits by actor newest-first', async () => {
      const list = await repo.listByActor({
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        actorId: '22222222-2222-2222-2222-222222222221' as UserId,
      });
      expect(list.length).toBeGreaterThanOrEqual(2);
      expect(list[0]?.id).toBe('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2');
    });
  });
}
