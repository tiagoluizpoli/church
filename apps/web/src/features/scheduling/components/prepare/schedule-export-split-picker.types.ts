import type {
  ExportPer,
  ExportSplitBy,
} from '@/features/scheduling/components/prepare/schedule-export-preview.types';

export interface ScheduleExportSplitPickerProps {
  /** The ways this Ministry can split, in the list's resting order. */
  options: readonly ExportSplitBy[];
  /** The chosen ways, at most two, in priority order; empty keeps one part. */
  value: ExportSplitBy[];
  onChange: (value: ExportSplitBy[]) => void;
  /** How many parts the chosen ways make, once known. */
  partCount?: number;
  /** Juntas, Por imagem (Por página) or Por arquivo, offered once split. */
  per: ExportPer;
  onPerChange: (per: ExportPer) => void;
  /** The file is a PDF: its images are pages. */
  pdf: boolean;
}

export interface SplitLabelInput {
  split: ExportSplitBy;
}
