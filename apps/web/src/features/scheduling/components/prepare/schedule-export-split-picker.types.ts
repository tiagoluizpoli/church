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
  /** Each chosen way's Juntas, Por imagem (Por página) or Por arquivo. */
  per: ExportPer[];
  onPerChange: (change: PerChange) => void;
  /** The file is a PDF: its images are pages. */
  pdf: boolean;
}

/** One Separar level's new choice. */
export interface PerChange {
  /** 0 for the first way, 1 for the second. */
  level: number;
  per: ExportPer;
}

export interface SplitLabelInput {
  split: ExportSplitBy;
}

export interface PerTilesProps {
  /** 0 for the first way, 1 for the second. */
  level: number;
  split: ExportSplitBy;
  value: ExportPer;
  /** The first way's choice, which the second never separates more than. */
  outer?: ExportPer;
  onChange: (per: ExportPer) => void;
  pdf: boolean;
}

export interface PerGlyphProps {
  per: ExportPer;
}
