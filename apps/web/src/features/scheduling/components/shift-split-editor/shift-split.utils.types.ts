import type { TimeOfDay } from '@lunalabs/time';

export type ShiftSplitMode = 'whole' | 'equal' | 'manual';

/** One manual Shift while it is edited; a half-entered time is `null`. */
export interface ManualSpanDraft {
  key: string;
  label: string;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
}

/** The editor's draft; `equalCount` stays text so invalid input is kept. */
export interface ShiftSplitDraft {
  mode: ShiftSplitMode;
  equalCount: string;
  spans: ManualSpanDraft[];
}

/** The recurring Time block the split lives in, as TimeOfDay (never Instants). */
export interface ShiftSplitBlockBounds {
  startTime: TimeOfDay;
  endTime: TimeOfDay;
}

export interface ShiftSplitSpan {
  label?: string;
  startTime: string;
  endTime: string;
}

/** The saved shape: the split discriminant the Usual setup API stores. */
export type ShiftSplitValue =
  | { kind: 'equal'; count: number }
  | { kind: 'manual'; spans: ShiftSplitSpan[] };

export type SpanProblem =
  | 'incomplete'
  | 'zeroDuration'
  | 'outsideBlock'
  | 'overlap';

export interface ShiftSplitProblems {
  count: boolean;
  noSpans: boolean;
  /** One entry per manual span, in order; `null` when that span is fine. */
  spans: (SpanProblem | null)[];
}

export interface DraftInput {
  draft: ShiftSplitDraft;
}

export interface ShiftSplitInput {
  shiftSplit: ShiftSplitValue;
}

export interface TimesInput {
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
}

export interface TimeRangeInput {
  startTime: string;
  endTime: string;
}

export interface SpanProblemsInput {
  spans: ManualSpanDraft[];
  block: ShiftSplitBlockBounds;
}

export interface ProblemsInput extends DraftInput {
  block: ShiftSplitBlockBounds;
}

export interface IsShiftSplitValidInput {
  problems: ShiftSplitProblems;
}

export interface ChangeModeInput extends DraftInput {
  mode: ShiftSplitMode;
  block: ShiftSplitBlockBounds;
}
