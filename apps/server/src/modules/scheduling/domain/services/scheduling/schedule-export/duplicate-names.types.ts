import type { ScheduleExportRow } from '@/modules/scheduling/domain/contracts/infrastructure/schedule-export.repository';

export interface DuplicateNamesInput {
  rows: ScheduleExportRow[];
}
