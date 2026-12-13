import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  time,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { church, churchAddress } from './church';
import { templatePrecedenceOutcomeEnum } from './enums';

export const eventTemplate = pgTable(
  'event_template',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    // A Recurrence (weekly weekdays or monthly entries); the server's value object validates it.
    recurrence: jsonb('recurrence').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('event_template_church_name_idx').on(
      table.churchId,
      sql`lower(${table.name})`,
    ),
  ],
);

/**
 * One Template Precedence answer per unordered pair of colliding
 * EventTemplates, stored with `template_a_id < template_b_id`; deleting either
 * template drops it.
 */
export const templatePrecedence = pgTable(
  'template_precedence',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    templateAId: uuid('template_a_id')
      .notNull()
      .references(() => eventTemplate.id, { onDelete: 'cascade' }),
    templateBId: uuid('template_b_id')
      .notNull()
      .references(() => eventTemplate.id, { onDelete: 'cascade' }),
    outcome: templatePrecedenceOutcomeEnum('outcome').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      'template_precedence_ordered_pair_check',
      sql`${table.templateAId} < ${table.templateBId}`,
    ),
    uniqueIndex('template_precedence_pair_idx').on(
      table.templateAId,
      table.templateBId,
    ),
    index('template_precedence_template_b_idx').on(table.templateBId),
    index('template_precedence_church_idx').on(table.churchId),
  ],
);

export const templateTimeBlock = pgTable(
  'template_time_block',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id')
      .notNull()
      .references(() => eventTemplate.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 255 }).notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    order: integer('order').notNull(),
    // Public Page visibility and a free-text place; copied onto generated EventTimeBlocks.
    isPublic: boolean('is_public').default(false).notNull(),
    place: varchar('place', { length: 120 }),
    // A Church Address as the place instead of free text; resolved when read.
    placeAddressId: uuid('place_address_id').references(
      () => churchAddress.id,
      {
        onDelete: 'set null',
      },
    ),
  },
  (table) => [
    check(
      'template_time_block_place_check',
      sql`${table.place} IS NULL OR ${table.placeAddressId} IS NULL`,
    ),
    check(
      'template_time_block_time_not_empty_check',
      sql`${table.startTime} != ${table.endTime}`,
    ),
    uniqueIndex('template_time_block_template_order_idx').on(
      table.templateId,
      table.order,
    ),
    uniqueIndex('template_time_block_template_label_idx').on(
      table.templateId,
      sql`lower(${table.label})`,
    ),
  ],
);
