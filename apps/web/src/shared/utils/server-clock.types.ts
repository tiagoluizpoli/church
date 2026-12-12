import type { Instant } from '@church/time';

export interface RecordServerDateInput {
  /** The response's `Date` header, if any. */
  header: string | undefined;
  /** When this device received the response. */
  receivedAt: Instant;
}
