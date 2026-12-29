import type { ReactNode } from 'react';

export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface CycleBuilderDateFiltersProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventQuery: string;
  onEventQueryChange: (value: string) => void;
  selectedDates: string[];
  onSelectedDatesChange: (dates: string[]) => void;
  /** The days a weekday or a range picks from: with or without the empty ones. */
  selectableDates: string[];
  /** How many date boxes the row lists. */
  shownCount: number;
  /** The days with events; a weekday that repeats among them gets a button. */
  eventDates: string[];
  showEmptyDays: boolean;
  onShowEmptyDaysChange: (show: boolean) => void;
  cycleStartDate: string;
  cycleEndDate: string;
  /** The row of date boxes, shown while open. */
  children: ReactNode;
}

/** The ends De and Até choose between. */
export interface DayRange {
  start: string;
  end: string;
}
