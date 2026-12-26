import type { ArchiveBlocker } from '@/features/core/ministries/components/archive-blockers.types';

export interface MinistryArchiveProps {
  ministryId: string;
  name: string;
}

export type CycleBlocker = Extract<ArchiveBlocker, { kind: 'cycle' }>;

export interface ArchiveRefusal {
  blockers: CycleBlocker[];
}
