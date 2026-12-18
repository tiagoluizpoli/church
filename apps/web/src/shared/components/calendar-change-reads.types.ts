import type { InvalidateQueryFilters } from '@tanstack/react-query';

type ReadsToRefresh = readonly InvalidateQueryFilters[];

/** The Modules' reads each calendar change makes stale, by the moment it happens. */
export interface CalendarChangeReads {
  /** A Cycle was opened to the Ministries. */
  cycleOpened: ReadsToRefresh;
  /** An open Event or block moved or was edited. */
  openEventChanged: ReadsToRefresh;
  /** An open Event or block was cancelled, hidden or shown again. */
  openEventCancelled: ReadsToRefresh;
  /** An EventTemplate was saved or deleted, so its blocks may differ. */
  templateChanged: ReadsToRefresh;
}
