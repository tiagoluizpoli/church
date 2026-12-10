import type { ReactNode } from 'react';
import type {
  ExportFormat,
  ScheduleExportSettings,
} from '@/features/scheduling/components/prepare/schedule-export-preview.types';

export interface ScheduleExportProps {
  ministryId: string;
  cycleId: string;
  /** Opens at once, as when the Event groups tab links back. */
  initialOpen?: boolean;
  /** Called once when it opened at once. */
  onOpened?: () => void;
  /** Opened from outside (a work bar button or menu row): no button of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Arquivo: a file the server renders, or the workbook built here. */
export type FormatChoice = ExportFormat | 'xlsx';

/** What the preview and the files show: the settings once they rested for the pause. */
export interface FileCountInput {
  format: FormatChoice;
  /** The export's images; undefined until the preview reports them. */
  count: number | undefined;
  /** Uma por parte: the count is the part's. */
  inPart?: boolean;
}

export interface AppliedExport {
  choice: FormatChoice;
  settings: ScheduleExportSettings;
}

export interface ExportRange {
  from: string;
  to: string;
}

export interface ExportSelectOption {
  value: string;
  label: string;
}

export interface ExportSelectProps {
  id: string;
  label: string;
  value: string;
  options: readonly ExportSelectOption[];
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  /** A short explanation under the select. */
  hint?: string;
}

/** Datas: the whole Cycle, from the Church's today to its end, or Escolher. */
export type ExportDates = 'whole' | 'ahead' | 'pick';

export interface ExportGroupProps {
  title: string;
  /** The group's current values, shown while it is folded. */
  summary: string;
  /** Folds on a phone; a computer shows every group open. */
  folds: boolean;
  children: ReactNode;
}
