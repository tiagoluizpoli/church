import type {
  DateMode,
  DateSpanMode,
} from '../../../utils/builder/cycle-builder-date.utils.types';

/** What the row of dates shows; hidden keeps the board's last days. */
export type DateChoice = 'hidden' | DateMode;

export interface CycleBuilderDateFiltersProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventQuery: string;
  onEventQueryChange: (value: string) => void;
  dateChoice: DateChoice;
  onDateChoiceChange: (choice: DateChoice) => void;
  /** Days picked on the row, said here while the row is hidden. */
  selectedDates: string[];
  onClearSelectedDates: () => void;
  dateSpanMode: DateSpanMode;
  onDateSpanModeChange: (mode: DateSpanMode) => void;
  rangeStart: string;
  onRangeStartChange: (value: string) => void;
  rangeEnd: string;
  onRangeEndChange: (value: string) => void;
  cycleStartDate: string;
  cycleEndDate: string;
  weekdayFilters: number[];
  weekday: number | null;
  onWeekdayChange: (weekday: number | null) => void;
  activeDateFilterCount: number;
  filtersAreDefault: boolean;
  onClearFilters: () => void;
  visibleDateCount: number;
  totalDateCount: number;
}
