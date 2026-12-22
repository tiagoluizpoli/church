import type { Instant } from '@lunalabs/time';

export interface FirstBillFromInput {
  /** When a price takes effect. */
  effectiveFrom: Instant;
  timeZone: string;
}
