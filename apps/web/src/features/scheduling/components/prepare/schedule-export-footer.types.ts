import type { ExportPage } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type { DownloadFormat } from '@/features/scheduling/hooks/use-schedule-export-files.types';

export interface ExportFilesInput {
  files: ExportPage[];
  format: DownloadFormat;
  /** The localized "Escala - <Ministry> - <Cycle>". */
  name: string;
  isDraft: boolean;
  /** Each split part's name, in order. */
  partNames: (string | null)[];
}

export interface ScheduleExportFooterProps {
  format: DownloadFormat;
  /** The files' "Escala - <Ministry> - <Cycle>" name, once known. */
  name: string;
  isDraft: boolean;
  /** The prefetched files; undefined until ready. */
  files: ExportPage[] | undefined;
  /** Each split part's name, in order. */
  partNames: (string | null)[];
  isFetching: boolean;
  /** Why the files could not be fetched. */
  error: Error | null;
  /** "4 imagens · Datas em colunas · Ciclo inteiro · <span>", once the count is known. */
  summary: string | undefined;
  /** The files were kept or sent. */
  onDone: () => void;
}
