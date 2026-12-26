import { index, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { eventTimeBlock } from './calendar';
import { church } from './church';
import { ministry } from './core';

/** A row means the Ministry serves the EventTimeBlock. */
export const actuallyServes = pgTable(
  'actually_serves',
  {
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    eventTimeBlockId: uuid('event_time_block_id')
      .notNull()
      .references(() => eventTimeBlock.id, { onDelete: 'cascade' }),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.ministryId, table.eventTimeBlockId] }),
    index('actually_serves_event_time_block_idx').on(table.eventTimeBlockId),
  ],
);
