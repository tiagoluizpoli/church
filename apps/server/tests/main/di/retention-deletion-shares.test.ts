import { describe, expect, it } from 'vitest';
import { buildRetentionDeletionShares } from '@/main/di/retention-deletion-shares';
import { RETENTION_SHARES } from '@/main/di/retention-shares';

describe('the retention shares (spec #1555)', () => {
  it('the job deletes exactly the Modules the rule counts for', () => {
    // Built only to read their Modules: nothing here is ever called.
    const deleting = buildRetentionDeletionShares({
      schedulingRetentionRepository: {} as never,
      outboxRepository: {} as never,
    });

    expect(deleting.map(({ module }) => module).toSorted()).toEqual(
      RETENTION_SHARES.map(({ module }) => module).toSorted(),
    );
  });
});
