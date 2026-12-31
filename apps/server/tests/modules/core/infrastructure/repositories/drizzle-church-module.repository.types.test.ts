import { describe, expect, it } from 'vitest';
import type { WriteRetentionInput } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository.types';

type RetentionValues = WriteRetentionInput['values'];

// Checked by the typecheck: the write needs no clearance, so no Module state.
describe('writeRetention (ADR-0029, spec #1555)', () => {
  it('takes the retention columns of migration 0135 and no Module state', () => {
    const marks: RetentionValues = {
      retentionFrom: null,
      retentionDeletionOn: null,
      retentionFirstQueuedAt: null,
      retentionLastQueuedAt: null,
      retentionFirstWarnedAt: null,
      retentionLastWarnedAt: null,
      dataDeletedAt: null,
    };
    // @ts-expect-error turning a Module on or off needs Billing's clearance
    const isOn: RetentionValues = { isOn: true };
    // @ts-expect-error so does moving when it went off
    const changedAt: RetentionValues = { changedAt: new Date(0) };

    expect(Object.keys({ ...marks, ...isOn, ...changedAt })).toHaveLength(9);
  });
});
