export interface MyScheduleRefreshVisibleData {
  assignments: unknown;
  schedules: unknown;
}

export interface UseMyScheduleRefreshOptions {
  visibleData: MyScheduleRefreshVisibleData;
  onRefresh: () => Promise<void>;
  /** A new scope (e.g. other filters) is a fresh baseline, not a background update. */
  scopeKey?: string;
  /** The data on screen is a previous scope's, kept while the new one loads. */
  isStale?: boolean;
}

export type MyScheduleRefreshState = 'idle' | 'refreshing' | 'error';
