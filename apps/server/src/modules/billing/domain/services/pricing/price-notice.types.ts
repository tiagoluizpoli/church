import type { Instant } from '@lunalabs/time';

export interface IsNoticeEnoughInput {
  announcedAt: Instant;
  effectiveFrom: Instant;
}
