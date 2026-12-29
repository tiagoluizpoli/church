import type { DateMode } from './cycle-builder-date.utils.types';

// Per browser, like the sidebar's memory (`app-shell-nav-memory`).
const DATE_ROW_KEY = 'schedule-board:date-row:v1';

/** The board's row of dates: whether it shows, and which days the board lists. */
export interface DateRowMemory {
  hidden: boolean;
  mode: DateMode;
}

/** Hidden the first time, so the schedule comes up. */
export const DEFAULT_DATE_ROW: DateRowMemory = {
  hidden: true,
  mode: 'event_dates',
};

export function readDateRowMemory(): DateRowMemory {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(DATE_ROW_KEY) ?? 'null',
    ) as Partial<DateRowMemory> | null;
    return {
      hidden: stored?.hidden !== false,
      mode:
        stored?.mode === 'all_cycle_dates' ? 'all_cycle_dates' : 'event_dates',
    };
  } catch {
    return DEFAULT_DATE_ROW;
  }
}

export function writeDateRowMemory(memory: DateRowMemory): void {
  try {
    window.localStorage.setItem(DATE_ROW_KEY, JSON.stringify(memory));
  } catch {
    // Full or blocked storage: the row still works, it just forgets.
  }
}
