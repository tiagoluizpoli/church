import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { eventTimeBlock } from '../core/calendar';
import { church } from '../core/church';
import { role, sector } from '../core/core';
import { ministryParticipation } from './participation';

export const shift = pgTable(
  'shift',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    participationId: uuid('participation_id')
      .notNull()
      .references(() => ministryParticipation.id, { onDelete: 'cascade' }),
    eventTimeBlockId: uuid('event_time_block_id')
      .notNull()
      .references(() => eventTimeBlock.id, { onDelete: 'cascade' }),
    startTime: timestamp('start_time', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    endTime: timestamp('end_time', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    label: varchar('label', { length: 255 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    // Leads with participation_id, so it also serves participation-only lookups.
    index('shift_participation_block_idx').on(
      table.participationId,
      table.eventTimeBlockId,
    ),
    index('shift_event_time_block_idx').on(table.eventTimeBlockId),
    check('shift_duration_check', sql`${table.startTime} < ${table.endTime}`),
  ],
);

export const shiftRequirement = pgTable(
  'shift_requirement',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    participationId: uuid('participation_id')
      .notNull()
      .references(() => ministryParticipation.id, { onDelete: 'cascade' }),
    shiftId: uuid('shift_id')
      .notNull()
      .references(() => shift.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    sectorId: uuid('sector_id')
      .notNull()
      .references(() => sector.id, { onDelete: 'cascade' }),
    peopleNeeded: integer('people_needed').default(1).notNull(),
    notes: text('notes'),
  },
  (table) => [
    index('shift_requirement_participation_idx').on(table.participationId),
    uniqueIndex('shift_requirement_shift_sector_role_idx').on(
      table.shiftId,
      table.sectorId,
      table.roleId,
    ),
    check(
      'shift_requirement_min_people_needed_check',
      sql`${table.peopleNeeded} >= 1`,
    ),
  ],
);
