import type { TimeOfDay } from '@lunalabs/time';
import type {
  HeadcountGridShift,
  HeadcountGridValues,
} from '@/features/scheduling/components/headcount-grid/headcount-grid';
import type { ShiftSplitDraft } from '@/features/scheduling/components/shift-split-editor/shift-split.utils';
import type { GetCycleParticipation200EventsItemEventTimeBlocksItem } from '@/infrastructure/api/churchAPI.schemas';

export type PreparationBlock =
  GetCycleParticipation200EventsItemEventTimeBlocksItem;

export interface PreparationSplitInput {
  draft: ShiftSplitDraft;
  block: PreparationBlock;
  timeZone: string;
}

export interface ResolveTimeInput {
  time: TimeOfDay;
  block: PreparationBlock;
  timeZone: string;
  end?: boolean;
  startTime?: TimeOfDay;
  savedInstant?: string;
}

export interface PreparationBlockInput {
  block: PreparationBlock;
  timeZone: string;
}

export interface PreparationSpan {
  startTime: string;
  endTime: string;
}

export interface EqualSpansInput {
  block: PreparationBlock;
  count: number;
}

export interface SameSpanInput {
  left: PreparationSpan;
  right: PreparationSpan;
}

export interface PreparationGridShift extends HeadcountGridShift {
  savedShiftId?: string;
}

export interface PreparationMinimumsInput {
  block: PreparationBlock;
  shifts: PreparationGridShift[];
}

export interface SeedShiftCountsInput {
  values: HeadcountGridValues;
  /** The Shifts shown before the split changed. */
  from: HeadcountGridShift[];
  to: HeadcountGridShift[];
}

export interface VerticalSpan {
  top: number;
  bottom: number;
}

export interface RevealOffsetInput {
  target: VerticalSpan;
  view: VerticalSpan;
}
