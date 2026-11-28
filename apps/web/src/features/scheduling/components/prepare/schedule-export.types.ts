import type { ExportFormat } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type { GetScheduleExportDataSplit } from '@/infrastructure/api/churchAPI.schemas';

export interface ScheduleExportProps {
  ministryId: string;
  cycleId: string;
  /** Opens at once, as when the Event groups tab links back. */
  initialOpen?: boolean;
  /** Called once when it opened at once. */
  onOpened?: () => void;
}

/** Formato: a file the server renders, or the workbook built here. */
export type FormatChoice = ExportFormat | 'xlsx';

export interface ExportRange {
  from: string;
  to: string;
}

export interface SplitQueryInput {
  split: GetScheduleExportDataSplit;
}
