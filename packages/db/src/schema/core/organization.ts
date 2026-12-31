import { relations, sql } from 'drizzle-orm';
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
import { user } from './auth';
import { invitationRevocationReasonEnum } from './enums';

// Better Auth's `organization` plugin owns these three tables. Their shape is
// dictated by the plugin's own schema declaration (see
// `better-auth/plugins/organization`), so columns are mirrored verbatim —
// including the absence of an `updated_at` on all three. Teams are disabled, so
// the plugin's `team`/`team_member` tables and the `invitation.team_id` column
// are deliberately absent.
//
// One exception: every organization identifier is a `uuid` rather than the
// plugin's generic `text`. An organization row *is* a Church, and `church` and
// every `church_id` foreign key beneath it are `uuid` — a text primary key
// could not be referenced by them. `packages/auth` therefore configures
// `advanced.database.generateId` with a UUID *function*, so the values Better
// Auth mints fit. Not the `'uuid'` shorthand — see the note there.

export const organization = pgTable('organization', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  logo: text('logo'),
  metadata: text('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
    .defaultNow()
    .notNull(),
});

export const member = pgTable(
  'member',
  {
    id: text('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** Better Auth's own role, always a plain membership: what a person may do is in `access_grant`. */
    betterAuthRole: text('role').$type<'member'>().default('member').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    // App-owned extension column, same exception as the `uuid` id above: the
    // plugin never writes or reads it, so it is safe to add outside its
    // schema declaration. Set on every successful Active Church entry —
    // auto-select and explicit selection alike — never by Better Auth itself.
    lastOpenedAt: timestamp('last_opened_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    index('member_organizationId_idx').on(table.organizationId),
    index('member_userId_idx').on(table.userId),
    // Better Auth inserts without looking: acceptance checks first (#1906).
    uniqueIndex('member_organization_user_idx').on(
      table.organizationId,
      table.userId,
    ),
    check('member_plain_role_check', sql`${table.betterAuthRole} = 'member'`),
  ],
);

export const invitation = pgTable(
  'invitation',
  {
    id: text('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    /** Better Auth copies it into `member.role` on acceptance, so it offers nothing but membership. */
    betterAuthRole: text('role').$type<'member'>(),
    /** The Church-wide Access Role acceptance grants; null offers plain membership. */
    offeredAccessRole: varchar('offered_access_role', {
      length: 64,
    }).$type<'admin'>(),
    status: text('status').default('pending').notNull(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** Empty once the sender deletes their account (spec #1545): the invitation stays valid. */
    inviterId: text('inviter_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    /** Closure facts recorded by the redemption transitions; null on rows closed before they existed. */
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
    acceptedById: text('accepted_by_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    /** A public pre-login decline sets the time but no actor. */
    declinedAt: timestamp('declined_at', { withTimezone: true, mode: 'date' }),
    declinedById: text('declined_by_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    /** Management resend throttle, per Church Invitation; defaults leave existing rows unthrottled. */
    lastResendAt: timestamp('last_resend_at', {
      withTimezone: true,
      mode: 'date',
    }),
    resendCount: integer('resend_count').default(0).notNull(),
    resendWindowStartedAt: timestamp('resend_window_started_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** Revocation facts; null on rows revoked before they were recorded. */
    canceledAt: timestamp('canceled_at', { withTimezone: true, mode: 'date' }),
    canceledById: text('canceled_by_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    cancelReason: invitationRevocationReasonEnum('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('invitation_organizationId_idx').on(table.organizationId),
    index('invitation_email_idx').on(table.email),
    check(
      'invitation_plain_role_check',
      sql`${table.betterAuthRole} = 'member'`,
    ),
    // One stored-pending Church offer per Church and address, expired included.
    uniqueIndex('invitation_organization_email_pending_idx')
      .on(table.organizationId, sql`lower(${table.email})`)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const organizationRelations = relations(organization, ({ many }) => ({
  members: many(member),
  invitations: many(invitation),
}));

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [member.userId],
    references: [user.id],
  }),
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  inviter: one(user, {
    fields: [invitation.inviterId],
    references: [user.id],
  }),
}));
