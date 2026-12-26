import type { CalendarDay } from '@lunalabs/time';

export interface PrepareCalendarProps {
  /** Cycle bounds, `yyyy-MM-dd` or full ISO date-time — only the calendar
   * date portion is used. Every rendered cell is inside these bounds; the
   * leader can never drag or edit the bounds themselves (research.md R3). */
  cycleStartDate: string;
  cycleEndDate: string;
  /** Days with >=1 Event, from `buildEventDayMarkers`. These retain a marker
   * on the rendered day strip. */
  eventDayMarkers: Set<string>;
  /** The active day-filter, or `null` when no filter is applied. */
  selectedDate: string | null;
  onSelectedDateChange: (date: string | null) => void;
}

export interface SnapToDayInput {
  days: Map<string, HTMLButtonElement>;
  position: number;
}

export interface DayOfMonthInput {
  day: CalendarDay;
}

export interface MoveFocusInput {
  fromIso: CalendarDay;
  delta: number;
}

export interface DragState {
  pointerId: number;
  startClientX: number;
  startScrollLeft: number;
  dayIso: string | null;
  hasDragged: boolean;
  captureElement: HTMLDivElement;
}

export interface ClearDragStateParams {
  pointerId: number;
}
