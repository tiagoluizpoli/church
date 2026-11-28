import type { ScheduleExportSettings } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type { GetScheduleExportFileFormat } from '@/infrastructure/api/churchAPI.schemas';

/** A downloaded file's format: a server-rendered file, or the workbook built here. */
export type DownloadFormat = GetScheduleExportFileFormat | 'xlsx';

export interface UseScheduleExportFilesInput {
  /** Settled settings, the same the preview shows. */
  settings: ScheduleExportSettings;
  enabled: boolean;
}
