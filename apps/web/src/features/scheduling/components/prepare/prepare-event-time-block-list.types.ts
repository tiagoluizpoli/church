import type { CalendarDay } from '@lunalabs/time';
import type {
  GetCycleParticipation200EventsItem,
  GetCycleParticipation200EventsItemEventTimeBlocksItem,
} from '@/infrastructure/api/churchAPI.schemas';

export interface PrepareEventTimeBlockListProps {
  events: GetCycleParticipation200EventsItem[];
  ministryId: string;
  cycleId: string;
  selectedBlockId?: string;
  /** A block is open beside the list: keep the columns that decide, one status each. */
  compact?: boolean;
  /** No filter is on: fold weeks that have fully elapsed on first render.
   * False (filtering) shows every group unfolded, so every match is visible. */
  foldElapsedWeeks?: boolean;
  /** The cycle's first and last day: a week label never runs past them. */
  cycleStart?: CalendarDay;
  cycleEnd?: CalendarDay;
}

export interface BlockLeaf {
  event: GetCycleParticipation200EventsItem;
  block: GetCycleParticipation200EventsItemEventTimeBlocksItem;
  /** Church day of the start, and the Sunday that opens its week. */
  day: CalendarDay;
  week: CalendarDay;
  /** It or its Event was cancelled: shown, but nothing to open or staff. */
  cancelled: boolean;
}

export interface BlockSummaryInput {
  block: GetCycleParticipation200EventsItemEventTimeBlocksItem;
}
