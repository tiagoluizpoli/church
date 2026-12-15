import { pgEnum } from 'drizzle-orm/pg-core';

export const eventStatusEnum = pgEnum('event_status', [
  'draft',
  'scheduled',
  'cancelled',
  'past',
]);

export const eventTimeBlockStatusEnum = pgEnum('event_time_block_status', [
  'active',
  'cancelled',
]);

export const cycleStateEnum = pgEnum('cycle_state', ['draft', 'sent', 'past']);

export const participationStateEnum = pgEnum('participation_state', [
  'preparing',
  'availability_requested',
  'assigning',
  'published',
]);

export const availabilityCheckStateEnum = pgEnum('availability_check_state', [
  'pending',
  'confirmed',
]);

export const assignmentStatusEnum = pgEnum('assignment_status', [
  'draft',
  'pending',
  'cancelled',
]);

export const auditActionEnum = pgEnum('audit_action', [
  'created',
  'updated',
  'deleted',
  'status_change',
  'event_cancelled',
]);

/** A Ministry's Send fallback for blocks with no Usual setup entry. */
export const defaultDirectionEnum = pgEnum('default_direction', [
  'all_in',
  'all_out',
]);
