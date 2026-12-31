import type { ministry } from '@church/db';
import type { Instant } from '@lunalabs/time';

export interface WorkUnderWayInput {
  churchId: string;
  /** One Ministry's id, or the outer query's `ministry` row. */
  ministryId: string | typeof ministry.id;
  now: Instant;
}
