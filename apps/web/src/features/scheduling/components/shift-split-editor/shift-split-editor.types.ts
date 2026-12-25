import type {
  ManualSpanDraft,
  ShiftSplitBlockBounds,
  ShiftSplitDraft,
  ShiftSplitMode,
  ShiftSplitProblems,
} from './shift-split.utils';

export interface ShiftSplitEditorProps {
  draft: ShiftSplitDraft;
  /** The Time block's recurring bounds; a caller with Instants adapts them. */
  block: ShiftSplitBlockBounds;
  problems: ShiftSplitProblems;
  onChange: (draft: ShiftSplitDraft) => void;
  disabled?: boolean;
}

export interface UpdateSpanInput {
  key: string;
  patch: Partial<ManualSpanDraft>;
}

export interface ModeOption {
  mode: ShiftSplitMode;
  label: () => string;
}

export interface SpanProblemTextInput {
  range: string;
}
