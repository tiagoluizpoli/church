import type { eventTimeBlock } from '@church/db';
import type { InferSelectModel } from 'drizzle-orm';

export type EventTimeBlockRow = InferSelectModel<typeof eventTimeBlock>;

export interface MapEventTimeBlockInput {
  row: EventTimeBlockRow;
}
