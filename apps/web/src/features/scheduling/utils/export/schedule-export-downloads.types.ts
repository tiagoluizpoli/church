import type { ExportPage } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type { DownloadFormat } from '@/features/scheduling/hooks/use-schedule-export-files.types';

export interface NameExportFilesInput {
  files: ExportPage[];
  format: DownloadFormat;
  /** The localized "Escala - <Ministry> - <Cycle>". */
  name: string;
  isDraft: boolean;
  /** When the files hold one part (Uma por parte), the part's name. */
  partName: string | null;
}
