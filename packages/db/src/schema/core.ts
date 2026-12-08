import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { church } from './church';
import {
  defaultDirectionEnum,
  membershipStatusEnum,
  ministryAccessLevelEnum,
  teamAccessLevelEnum,
  volunteerStatusEnum,
} from './enums';

/**
 * `deleted_at` is the Ministry's archive marker. Active names are unique per
 * Church ignoring case; an archived Ministry frees its name for a new identity.
 */
export const ministry = pgTable(
  'ministry',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    defaultDirection: defaultDirectionEnum('default_direction')
      .default('all_out')
      .notNull(),
    /** The export's catch-all Event group as renamed; null keeps the default. */
    eventGroupCatchAllName: varchar('event_group_catch_all_name', {
      length: 255,
    }),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('ministry_church_active_name_idx')
      .on(table.churchId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} IS NULL`),
  ],
);

/**
 * A retired profile (`leftAt` set) keeps its original `churchId` forever, so
 * every assignment, membership and unavailable-shift record hanging off it stays
 * attributed to the Church that actually received the service — the row is
 * never moved or deleted, only superseded. `successorVolunteerId` makes the
 * chain walkable without an audit query. Retirement is an axis independent of
 * `status`, which keeps meaning "currently servable".
 */
export const volunteer = pgTable(
  'volunteer',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    status: volunteerStatusEnum('status').default('active').notNull(),
    notes: text('notes'),
    leftAt: timestamp('left_at', { withTimezone: true, mode: 'date' }),
    successorVolunteerId: uuid('successor_volunteer_id').references(
      (): AnyPgColumn => volunteer.id,
    ),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    /** One *active* profile per User — the structural backstop against a double transfer. */
    uniqueIndex('volunteer_user_id_active_idx')
      .on(table.userId)
      .where(sql`${table.leftAt} IS NULL`),
  ],
);

export const team = pgTable('team', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id')
    .notNull()
    .references(() => church.id, { onDelete: 'cascade' }),
  ministryId: uuid('ministry_id')
    .notNull()
    .references(() => ministry.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
});

/**
 * Junction table linking Volunteers to Ministries.
 *
 * Team membership hangs off `ministry_membership_team` (many-to-many, no primary
 * team) and role qualification off `ministry_membership_role`.
 *
 * **Access Level Model**: Leadership is NOT stored as a column on `team` or
 * `ministry`. Instead, `ministry_access_level` on this join table designates
 * ministry-wide leadership, and `ministry_membership_team.access_level`
 * designates leadership scoped to a specific team.
 *
 * - `leader`     → Ministry Leader (full ministry authority)
 * - `volunteer`   → Regular member
 *
 * TeamLeader is no longer a value here: it is a `ministry_membership_team`
 * row with `access_level: 'leader'`, scoped only to the teams that row
 * points at — not a ministry-wide deputy.
 */
export const ministryMembership = pgTable(
  'ministry_membership',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    volunteerId: uuid('volunteer_id')
      .notNull()
      .references(() => volunteer.id, { onDelete: 'cascade' }),
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    /** Ministry-wide access level — sole source of truth for ministry leadership designation. */
    ministryAccessLevel: ministryAccessLevelEnum('ministry_access_level')
      .default('volunteer')
      .notNull(),
    status: membershipStatusEnum('status').default('active').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    /**
     * Set when a Volunteer Transfer retires this membership (spec §8.2). The
     * `ministry_membership_role` and `ministry_membership_team` rows are left in
     * place — they record *why* a past Assignment was possible.
     */
    leftAt: timestamp('left_at', { withTimezone: true, mode: 'date' }),
    /**
     * A direct add (ADR-0019) by someone else: its undo window (UI: Desfazer),
     * who made it (only they may undo it) and whether it created the
     * Volunteer profile (an undo then removes that too). Null otherwise.
     */
    undoKey: uuid('undo_key'),
    undoEndsAt: timestamp('undo_ends_at', { withTimezone: true, mode: 'date' }),
    undoActorId: text('undo_actor_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    undoRemovesVolunteer: boolean('undo_removes_volunteer'),
  },
  (table) => [
    index('ministry_membership_church_volunteer_status_idx').on(
      table.churchId,
      table.volunteerId,
      table.status,
    ),
    // A Volunteer's or a Ministry's memberships, read without the Church (#1487 P12).
    index('ministry_membership_volunteer_status_idx').on(
      table.volunteerId,
      table.status,
    ),
    index('ministry_membership_ministry_status_idx').on(
      table.ministryId,
      table.status,
    ),
  ],
);

/**
 * A Ministry Role. Archive (`archived_at`) hides it from new use only:
 * qualifications, ShiftRequirements and Assignments keep pointing at it.
 */
export const role = pgTable(
  'role',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('role_ministry_active_name_idx')
      .on(table.ministryId, sql`lower(${table.name})`)
      .where(sql`${table.archivedAt} IS NULL`),
  ],
);

/**
 * A named spot or duty a Ministry staffs every Cycle (pt-BR *Setor*, ADR-0007),
 * e.g. *Babies Room* or *Main Door*. Each ShiftRequirement and UsualSetup
 * headcount names one Sector and one Role.
 */
export const sector = pgTable(
  'sector',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    /** Retired from new use; history keeps resolving it by id. */
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('sector_ministry_active_name_idx')
      .on(table.ministryId, sql`lower(${table.name})`)
      .where(sql`${table.archivedAt} IS NULL`),
  ],
);

/**
 * Qualification: which roles a ministry member is able to fill.
 *
 * Hung off the **membership**, not the volunteer, because roles are
 * ministry-scoped and one person can serve in several ministries. Every role
 * requires a ministry — there are no global roles.
 *
 * Eligibility is "qualified for the role"; the requirement's Sector does not
 * narrow it.
 */
export const ministryMembershipRole = pgTable(
  'ministry_membership_role',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    ministryMembershipId: uuid('ministry_membership_id')
      .notNull()
      .references(() => ministryMembership.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('ministry_membership_role_membership_role_idx').on(
      table.ministryMembershipId,
      table.roleId,
    ),
  ],
);

/**
 * Team membership for a ministry member — flat many-to-many, no primary team.
 *
 * Replaces the single `ministry_membership.team_id` column: a member of Kids can
 * belong to both "2-4 yrs" and "5-14 yrs".
 */
export const ministryMembershipTeam = pgTable(
  'ministry_membership_team',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    ministryMembershipId: uuid('ministry_membership_id')
      .notNull()
      .references(() => ministryMembership.id, { onDelete: 'cascade' }),
    teamId: uuid('team_id')
      .notNull()
      .references(() => team.id, { onDelete: 'cascade' }),
    /** Team-scoped access level — TeamLeader is a row here at `'leader'`, scoped only to this team. */
    accessLevel: teamAccessLevelEnum('access_level')
      .default('member')
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('ministry_membership_team_membership_team_idx').on(
      table.ministryMembershipId,
      table.teamId,
    ),
  ],
);
