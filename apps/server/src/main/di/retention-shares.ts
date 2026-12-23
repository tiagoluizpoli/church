import type { ModuleRetentionShare } from '@/modules/core/domain/contracts/application/module-retention-share';
import { SCHEDULING_RETENTION_SHARE } from '@/modules/scheduling/domain/retention/scheduling-retention-share';

/** Every switchable Module's retention share; one without it is never counted. */
export const RETENTION_SHARES: readonly ModuleRetentionShare[] = [
  SCHEDULING_RETENTION_SHARE,
];
