import type { ExportPage } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import type { DownloadFormat } from '@/features/scheduling/hooks/use-schedule-export-files.types';

export interface ScheduleExportFooterProps {
  format: DownloadFormat;
  /** The files' "Escala - <Ministry> - <Cycle>" name, once known. */
  name: string;
  isDraft: boolean;
  /** The prefetched files; undefined until ready. */
  files: ExportPage[] | undefined;
  /** With Uma por parte, the part's name. */
  partName: string | null;
  /** With Uma por parte, Baixar todas as partes: every part's named files. */
  readAllParts: (() => Promise<File[]>) | null;
  /** A phone: Compartilhar is offered there only. */
  isMobile: boolean;
  isFetching: boolean;
  /** Why the files could not be fetched. */
  error: Error | null;
  /** "4 imagens · Datas em colunas · Ciclo inteiro · <span>", once the count is known. */
  summary: string | undefined;
  /** The files were kept or sent. */
  onDone: () => void;
}
