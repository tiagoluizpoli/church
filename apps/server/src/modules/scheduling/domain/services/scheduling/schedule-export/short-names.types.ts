import type { ScheduleExportRow } from '@/modules/scheduling/domain/contracts/infrastructure/schedule-export.repository';

export interface ShortNamesInput {
  rows: ScheduleExportRow[];
}

export interface FirstAndLastInput {
  name: string;
}
