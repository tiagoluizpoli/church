import { SCHEDULING_MODULE } from '../scheduling-module';
import type { ModuleRetentionShare } from '@/modules/core/domain/contracts/application/module-retention-share';

/** Volunteer Scheduling answers the retention extension point: every table it owns goes. */
export const SCHEDULING_RETENTION_SHARE: ModuleRetentionShare = {
  module: SCHEDULING_MODULE,
};
