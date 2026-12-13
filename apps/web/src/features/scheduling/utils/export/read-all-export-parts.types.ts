import type { Locale } from '@lunalabs/time';
import type { QueryClient } from '@tanstack/react-query';
import type { ScheduleExportSettings } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type { DownloadFormat } from '@/features/scheduling/hooks/use-schedule-export-files.types';
import type { GetScheduleExportData200 } from '@/infrastructure/api/churchAPI.schemas';

export interface ReadAllExportPartsInput {
  queryClient: QueryClient;
  /** The settled settings, the first level Por arquivo; each file is read in turn. */
  settings: ScheduleExportSettings;
  format: DownloadFormat;
  /** The export data, whose parts Excel builds a workbook from each. */
  data: GetScheduleExportData200;
  /** Each file's name, in order. */
  partNames: string[];
  /** The localized "Escala - <Ministry> - <Cycle>". */
  name: string;
  locale: Locale;
}
