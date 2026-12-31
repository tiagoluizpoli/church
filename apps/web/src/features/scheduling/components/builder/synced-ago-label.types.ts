export interface FormatSyncedAgoInput {
  syncedAt: number;
  now: number;
}

export interface SyncedAgoLabelProps {
  /** Epoch ms of the last successful read. Absent before the first one lands. */
  syncedAt?: number;
  isRefreshing?: boolean;
  className?: string;
}
