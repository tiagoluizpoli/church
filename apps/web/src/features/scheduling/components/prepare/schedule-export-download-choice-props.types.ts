import type { ExportDownloadRequest } from '@/features/scheduling/components/prepare/schedule-export-download-choice.types';

export interface ScheduleExportDownloadChoiceProps {
  /** Whether the question shows. */
  open: boolean;
  /** The files asked about, kept while the question fades out. */
  request: ExportDownloadRequest | null;
  /** Cancelar, Escape, or an answer given: the question goes away. */
  onClose: () => void;
  /** The files were handed to the browser. */
  onDone: () => void;
}
