import type { ArchiveBlocker } from '@/features/core/ministries/components/archive-blockers.types';

export interface MinistryArchiveProps {
  ministryId: string;
  name: string;
  /** False while the Ministry doesn't use Scheduling: nothing here speaks of schedules. */
  hasSchedules: boolean;
}

export type CycleBlocker = Extract<ArchiveBlocker, { kind: 'cycle' }>;

export interface ArchiveRefusal {
  blockers: CycleBlocker[];
}
