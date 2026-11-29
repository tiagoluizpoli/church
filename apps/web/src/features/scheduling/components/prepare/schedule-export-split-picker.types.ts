import type { ExportSplitBy } from '@/features/scheduling/components/prepare/schedule-export-preview.types';

export interface ScheduleExportSplitPickerProps {
  /** The ways this Ministry can split, in the list's resting order. */
  options: readonly ExportSplitBy[];
  /** The chosen ways, in priority order; empty keeps one part. */
  value: ExportSplitBy[];
  onChange: (value: ExportSplitBy[]) => void;
  /** How many parts the chosen ways make, once known. */
  partCount?: number;
}

export interface SplitLabelInput {
  split: ExportSplitBy;
}

/** Swap the chosen way at `from` with its neighbour at `to`. */
export interface SplitMoveInput {
  from: number;
  to: number;
}
