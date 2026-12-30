import { sql } from 'drizzle-orm';
import {
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { user } from '../core/auth';
import { church } from '../core/church';
import { ministry } from '../core/core';

/**
 * Who was granted which Access Role, for the whole Church or for one Ministry
 * (ADR-0023). A row alone gives nothing: the shared conditions also ask for the
 * membership behind it, so only they and the grant repository
 * (`src/access-grants.ts`) use this table.
 *
 * Nothing removes a Church Membership today. Whoever first does must remove its
 * grants too: a leftover one counts again if the membership comes back. In the
 * same transaction, under the Church lock, they also cancel a pending Ownership
 * Transfer to that person (`cancelForDepartedReceiver`), and never remove the
 * Owner's.
 */
export const accessGrant = pgTable(
  'access_grant',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    /** Null: held for the whole Church. */
    ministryId: uuid('ministry_id').references(() => ministry.id, {
      onDelete: 'cascade',
    }),
    /** The role's name in the permission catalog, where its Module declares it. */
    role: varchar('role', { length: 64 }).notNull(),
    /** Null: copied from the columns that held access before, so nobody knows since when. */
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).defaultNow(),
  },
  (table) => [
    unique('access_grant_holder_unique')
      .on(table.userId, table.churchId, table.role, table.ministryId)
      .nullsNotDistinct(),
    // Who holds a role here: the unique key above starts with the person.
    index('access_grant_church_role_idx').on(table.churchId, table.role),
    uniqueIndex('access_grant_one_owner_idx')
      .on(table.churchId)
      .where(sql`${table.role} = 'owner'`),
    // An Owner never holds Admin too, whoever writes it: an accepted admin
    // invitation gives Admin without the Church lock.
    uniqueIndex('access_grant_owner_or_admin_idx')
      .on(table.churchId, table.userId)
      .where(sql`${table.role} in ('owner', 'admin')`),
  ],
);
