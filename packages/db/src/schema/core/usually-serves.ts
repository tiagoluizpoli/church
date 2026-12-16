import { boolean, index, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { church } from './church';
import { ministry } from './core';
import { templateTimeBlock } from './event-templates';

/**
 * Whether a Ministry usually serves a TemplateTimeBlock. No row means it was
 * never set up, which differs from `serves = false`.
 */
export const usuallyServes = pgTable(
  'usually_serves',
  {
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    templateTimeBlockId: uuid('template_time_block_id')
      .notNull()
      .references(() => templateTimeBlock.id, { onDelete: 'cascade' }),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    serves: boolean('serves').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ministryId, table.templateTimeBlockId] }),
    index('usually_serves_template_time_block_idx').on(
      table.templateTimeBlockId,
    ),
  ],
);
