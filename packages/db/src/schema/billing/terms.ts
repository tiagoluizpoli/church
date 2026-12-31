import {
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from '../core/auth';
import { church } from '../core/church';

/**
 * A version of the Terms of Use (spec #1550): platform data, written by a
 * migration or the operator. The version in effect at an instant is the latest
 * one effective at or before it; its text is a page in the repo.
 */
export const termsVersion = pgTable('terms_version', {
  /** The version's name, as the Terms page and Módulos show it. */
  version: text('version').primaryKey(),
  announcedAt: timestamp('announced_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
  effectiveFrom: timestamp('effective_from', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
});

/**
 * A Church's acceptance of a Terms version, by its Owner. Who accepted is
 * cleared when that User is deleted; the version and the time stay as the
 * Church's proof (ADR-0027).
 */
export const termsAcceptance = pgTable(
  'terms_acceptance',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    version: text('version')
      .notNull()
      .references(() => termsVersion.version),
    acceptedById: text('accepted_by_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    acceptedAt: timestamp('accepted_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.churchId, table.version] })],
);

/**
 * The Terms notice sent to a Church's Owner on a version's effective day,
 * while it wasn't accepted (spec #1550, section 8): one row per Church and
 * version, so the hourly job sends it once.
 */
export const termsNotice = pgTable(
  'terms_notice',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    version: text('version')
      .notNull()
      .references(() => termsVersion.version),
    sentAt: timestamp('sent_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.churchId, table.version] })],
);
