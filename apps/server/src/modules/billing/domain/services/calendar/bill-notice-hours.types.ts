import type { Instant } from '@lunalabs/time';

export interface IsBillNoticeTimeInput {
  instant: Instant;
  /** The Church's. */
  timeZone: string;
}
