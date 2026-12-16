import type { ScheduleExportRow } from '@/domain/contracts/infrastructure/schedule-export.repository';

export interface DuplicateNamesInput {
  rows: ScheduleExportRow[];
}
