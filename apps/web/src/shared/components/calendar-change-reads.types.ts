import type { InvalidateQueryFilters } from '@tanstack/react-query';

type ReadsToRefresh = readonly InvalidateQueryFilters[];

/** The Modules' reads each calendar change makes stale, by the moment it happens. */
export interface CalendarChangeReads {
  /** A Cycle was sent to the Ministries. */
  cycleSent: ReadsToRefresh;
  /** A sent Event or block moved or was edited. */
  sentEventChanged: ReadsToRefresh;
  /** A sent Event or block was cancelled, hidden or shown again. */
  sentEventCancelled: ReadsToRefresh;
  /** An EventTemplate was saved or deleted, so its blocks may differ. */
  templateChanged: ReadsToRefresh;
}
