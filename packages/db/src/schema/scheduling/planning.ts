import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';
import { ministry } from '../core/core';
import { templateTimeBlock } from '../core/event-templates';
import { cycleStateEnum } from './enums';

export interface EqualShiftSplitSpec {
  kind: 'equal';
  count: number;
}

export interface ManualShiftSpan {
  label?: string;
  startTime: string;
  endTime: string;
}

export interface ManualShiftSplitSpec {
  kind: 'manual';
  spans: ManualShiftSpan[];
}

export type ShiftSplitSpec = EqualShiftSplitSpec | ManualShiftSplitSpec;

/** One positive count for a Sector × Role in one Shift of the split. */
export interface UsualSetupHeadcount {
  /** Zero-based chronological Shift the split generates. */
  shiftIndex: number;
  sectorId: string;
  roleId: string;
  peopleNeeded: number;
}

export const cycle = pgTable(
  'cycle',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    startDate: date('start_date', { mode: 'date' }).notNull(),
    endDate: date('end_date', { mode: 'date' }).notNull(),
    state: cycleStateEnum('state').default('draft').notNull(),
    /** Durable Send history: set by Send and kept through Past, unlike `state`. */
    hasBeenSent: boolean('has_been_sent').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check('cycle_date_check', sql`${table.startDate} <= ${table.endDate}`),
    index('cycle_church_state_idx').on(table.churchId, table.state),
  ],
);

export const usualSetup = pgTable(
  'usual_setup',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    sourceTemplateTimeBlockId: uuid('source_template_time_block_id')
      .notNull()
      .references(() => templateTimeBlock.id, { onDelete: 'cascade' }),
    serves: boolean('serves').default(true).notNull(),
    shiftSplit: jsonb('shift_split').$type<ShiftSplitSpec>().notNull(),
    headcounts: jsonb('headcounts')
      .$type<UsualSetupHeadcount[]>()
      .default([])
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('usual_setup_ministry_block_idx').on(
      table.ministryId,
      table.sourceTemplateTimeBlockId,
    ),
  ],
);
