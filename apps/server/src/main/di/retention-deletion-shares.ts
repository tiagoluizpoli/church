import type { BuildRetentionDeletionSharesInput } from './retention-deletion-shares.types';
import type { IModuleRetentionDeletionShare } from '@/modules/core/domain/contracts/application/module-retention-share';
import { SchedulingRetentionShare } from '@/modules/scheduling/application/scheduling-retention-share';

/**
 * Every switchable Module's retention share with its deletion, for the
 * retention job alone (spec #1555). Each Module here is in `RETENTION_SHARES`.
 */
export function buildRetentionDeletionShares({
  schedulingRetentionRepository,
  outboxRepository,
}: BuildRetentionDeletionSharesInput): IModuleRetentionDeletionShare[] {
  return [
    new SchedulingRetentionShare({
      repository: schedulingRetentionRepository,
      outboxRepository,
    }),
  ];
}
