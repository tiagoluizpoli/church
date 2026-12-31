import type { KeyboardEvent } from 'react';
import type { useDateStripDragScroll } from '../../../hooks/use-cycle-board-drag-scroll';
import type { CycleBuilderEventSummary } from '../../../hooks/use-cycle-builder';

export interface CycleBuilderDateStripProps {
  /** Every selected day, including any the date filters currently hide. */
  selectedDates: string[];
  onSelectedDatesChange: (dates: string[]) => void;
  /** The chips: the cycle's dates left after the "Mostrar" and date filters. */
  dates: string[];
  eventsForDate: Map<string, CycleBuilderEventSummary[]>;
  dragScroll: ReturnType<typeof useDateStripDragScroll>;
}

export interface DayStaffing {
  percent: number;
  hasRequirement: boolean;
  eventCount: number;
}

export interface DayStaffingInput {
  events: CycleBuilderEventSummary[];
}

export interface ChipKeyDownInput {
  event: KeyboardEvent<HTMLButtonElement>;
  date: string;
}

export interface ToggleInput {
  date: string;
  range: boolean;
}
