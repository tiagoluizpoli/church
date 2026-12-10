import type { ScheduleExportRow } from '@/domain/contracts/infrastructure/schedule-export.repository';

export interface ShortNamesInput {
  rows: ScheduleExportRow[];
}
