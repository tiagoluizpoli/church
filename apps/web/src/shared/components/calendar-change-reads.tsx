import { createContext, type ReactNode, useContext } from 'react';
import type { CalendarChangeReads } from '@/shared/components/calendar-change-reads.types';

const CalendarChangeReadsContext = createContext<
  CalendarChangeReads | undefined
>(undefined);

interface CalendarChangeReadsProviderProps {
  /** A module constant: a new object each render would re-render every reader. */
  reads: CalendarChangeReads;
  children: ReactNode;
}

/** Hands Core's calendar the Modules' reads that follow a calendar change. */
export function CalendarChangeReadsProvider({
  reads,
  children,
}: CalendarChangeReadsProviderProps) {
  return (
    <CalendarChangeReadsContext.Provider value={reads}>
      {children}
    </CalendarChangeReadsContext.Provider>
  );
}

/** The reads to refresh beside the calendar's own after each change. */
export function useCalendarChangeReads(): CalendarChangeReads {
  const reads = useContext(CalendarChangeReadsContext);
  if (reads === undefined) {
    throw new Error(
      'useCalendarChangeReads must be used within a CalendarChangeReadsProvider',
    );
  }
  return reads;
}
