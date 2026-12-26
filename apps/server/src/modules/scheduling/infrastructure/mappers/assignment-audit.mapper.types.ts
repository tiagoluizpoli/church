import type { assignmentAudit } from '@church/db';
import type { InferSelectModel } from 'drizzle-orm';

/** The log name is support's, never mapped: reads may leave it out. */
export type AssignmentAuditRow = Omit<
  InferSelectModel<typeof assignmentAudit>,
  'actorName'
>;
