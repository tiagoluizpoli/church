import {
  pgTable,
  smallint,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';
import { ministry } from '../core/core';
import { defaultDirectionEnum } from './enums';

/**
 * Scheduling's part of a Ministry. The app writes a row for every Ministry,
 * archived included, when the Ministry is created, but nothing enforces it:
 * a missing row reads as serving, with Prep and Wrap-up 0.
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
    /** When a stop of serving Scheduling was asked for; null while serving. */
    stopRequestedAt: timestamp('stop_requested_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** How early the Ministry's people arrive before its first Shift in a block. */
    prepMinutes: smallint('prep_minutes').default(0).notNull(),
    /** How long the Ministry's people stay after its Shift ends. */
    wrapUpMinutes: smallint('wrap_up_minutes').default(0).notNull(),
  },
);
