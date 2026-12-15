import { pgTable, uuid, varchar } from 'drizzle-orm/pg-core';
import { church } from '../core/church';
import { ministry } from '../core/core';
import { defaultDirectionEnum } from './enums';

/**
 * A Ministry's Scheduling settings. A row exists only while a value differs
 * from its default: no row reads as `all_out` and the default catch-all name.
 */
export const ministrySchedulingSettings = pgTable(
  'ministry_scheduling_settings',
  {
    ministryId: uuid('ministry_id')
      .primaryKey()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    defaultDirection: defaultDirectionEnum('default_direction')
      .default('all_out')
      .notNull(),
    /** The export's catch-all Event group as renamed; null keeps the default. */
    eventGroupCatchAllName: varchar('event_group_catch_all_name', {
      length: 255,
    }),
  },
);
