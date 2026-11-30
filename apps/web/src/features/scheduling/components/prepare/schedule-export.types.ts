import type {
  ExportFormat,
  ExportSplitBy,
  ScheduleExportSettings,
} from '@/features/scheduling/components/prepare/schedule-export-preview.types';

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

/** What the preview and the files show: the settings of the last Atualizar prévia. */
export interface AppliedExport {
  choice: FormatChoice;
  settings: ScheduleExportSettings;
}

export interface ExportRange {
  from: string;
  to: string;
}

export interface SplitQueryInput {
  /** In priority order; empty keeps one part. */
  split: ExportSplitBy[];
}

export interface ExportSelectProps {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  className?: string;
}
