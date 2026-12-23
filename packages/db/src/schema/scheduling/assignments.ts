import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from '../core/auth';
import { cycle } from '../core/calendar';
import { church } from '../core/church';
import { ministry, role, volunteer } from '../core/core';
import { availabilityCheck } from './availability-checks';
import { assignmentStatusEnum, auditActionEnum } from './enums';
import { ministryParticipation } from './participation';
import { shift, shiftRequirement } from './scheduling';

export const assignment = pgTable(
  'assignment',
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
    /** Empty once the Volunteer's Person deletes their account (spec #1545): the row stays. */
    volunteerId: uuid('volunteer_id').references(() => volunteer.id, {
      onDelete: 'restrict',
    }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    shiftRequirementId: uuid('shift_requirement_id')
      .notNull()
      .references(() => shiftRequirement.id, { onDelete: 'cascade' }),
    status: assignmentStatusEnum('status').default('pending').notNull(),
    reason: text('reason'),
    assignedAt: timestamp('assigned_at', {
      withTimezone: true,
      mode: 'date',
    })
      .defaultNow()
      .notNull(),
    assignedBy: text('assigned_by').references(() => user.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    index('assignment_church_volunteer_idx').on(
      table.churchId,
      table.volunteerId,
    ),
    index('assignment_shift_requirement_idx').on(table.shiftRequirementId),
    index('assignment_participation_idx').on(table.participationId),
    // Partial: a volunteer may hold only one ACTIVE assignment per Shift.
    // Cancelled rows are excluded so a volunteer can be re-assigned
    // (or substituted in) after the same Shift was cancelled for them.
    uniqueIndex('assignment_shift_volunteer_idx')
      .on(table.shiftId, table.volunteerId)
      .where(sql`${table.status} IN ('draft', 'pending')`),
    check(
      'assignment_status_check',
      sql`${table.status} IN ('draft', 'pending', 'cancelled')`,
    ),
  ],
);

export const unavailableShift = pgTable(
  'unavailable_shift',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    availabilityCheckId: uuid('availability_check_id')
      .notNull()
      .references(() => availabilityCheck.id, { onDelete: 'cascade' }),
    shiftId: uuid('shift_id')
      .notNull()
      .references(() => shift.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('unavailable_shift_check_shift_idx').on(
      table.availabilityCheckId,
      table.shiftId,
    ),
    index('unavailable_shift_shift_idx').on(table.shiftId),
  ],
);

export const assignmentAudit = pgTable('assignment_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id')
    .notNull()
    .references(() => church.id, { onDelete: 'cascade' }),
  /** No foreign key: the audit outlives a hard-deleted Assignment it names. */
  assignmentId: uuid('assignment_id').notNull(),
  /** Empty once the actor deletes their account (spec #1545). */
  actorId: text('actor_id').references(() => user.id, {
    onDelete: 'restrict',
  }),
  /** The actor's name, written only by their Account deletion and kept for a year. */
  actorName: text('actor_name'),
  action: auditActionEnum('action').notNull(),
  reason: text('reason'),
  /**
   * Correlation id of the wider act that produced this row, when it had one —
   * e.g. a Volunteer Transfer's cancellations (spec §4.4/§8.4) are reached
   * through this table by `correlationId`. Null for ordinary assignment edits.
   */
  correlationId: text('correlation_id'),
  timestamp: timestamp('timestamp', {
    withTimezone: true,
    mode: 'date',
  })
    .defaultNow()
    .notNull(),
});

/**
 * One committed Assignment proposal Apply (ADR 0013), keyed by the
 * client's application key per Church so a retry recovers its outcome.
 */
export const assignmentProposalApplication = pgTable(
  'assignment_proposal_application',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    applicationKey: uuid('application_key').notNull(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => cycle.id, { onDelete: 'cascade' }),
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    reviewToken: text('review_token').notNull(),
    /** The created Assignments: `[{ assignmentId, shiftRequirementId, volunteerId }]`. */
    additions: jsonb('additions').notNull(),
    appliedBy: text('applied_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    appliedAt: timestamp('applied_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.churchId, table.applicationKey] })],
);
