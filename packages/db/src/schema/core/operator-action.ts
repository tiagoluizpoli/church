import { sql } from 'drizzle-orm';
import {
  check,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { operatorActionKindEnum } from './enums';

/** The facts a change touched, as plain values. */
export type OperatorActionFactsJson = Record<string, string | number>;

/**
 * The Operator Action log (spec #1554, section 2): one row per change the
 * Platform Operator made, written in the change's transaction and never
 * edited or removed. The Church is a copy with no link, so its rows outlive a
 * whole-Church deletion (P3). Never shown to a Church.
 */
export const operatorAction = pgTable(
  'operator_action',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull(),
    operatorId: text('operator_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Empty for a platform-wide change: a price or a Terms version. */
    churchId: uuid('church_id'),
    churchName: text('church_name'),
    kind: operatorActionKindEnum('kind').notNull(),
    reason: text('reason').notNull(),
    before: jsonb('before').$type<OperatorActionFactsJson>().notNull(),
    after: jsonb('after').$type<OperatorActionFactsJson>().notNull(),
  },
  (table) => [
    check(
      'operator_action_reason_check',
      sql`btrim(${table.reason}) <> '' and char_length(${table.reason}) <= 500`,
    ),
    check(
      'operator_action_church_check',
      sql`(${table.churchId} is null) = (${table.churchName} is null)`,
    ),
  ],
);
