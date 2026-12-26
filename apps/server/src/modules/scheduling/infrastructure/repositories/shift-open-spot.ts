import { assignment, shift, shiftRequirement } from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, count, eq, gt, inArray, type SQL, sql } from 'drizzle-orm';
import type { ShiftOpenSpotInput } from '../../domain/contracts/infrastructure/shift-open-spot';
import { ACTIVE_ASSIGNMENT_STATUSES } from '../../domain/entities/assignment';

/**
 * The one query condition for a Shift with an unfilled spot: it has not
 * started, and some ShiftRequirement of it holds fewer live (draft or pending)
 * Assignments than it needs. After publishing, a not-confirmed availability
 * check stays answerable for these Shifts, and Remind reaches its Volunteer
 * (CONTEXT.md, AvailabilityCheck). The query joins `shift` under its own name.
 */
export function shiftHasOpenSpot({ at }: ShiftOpenSpotInput): SQL {
  const filled = sql`(select ${count()} from ${assignment} where ${and(
    eq(assignment.shiftRequirementId, shiftRequirement.id),
    inArray(assignment.status, [...ACTIVE_ASSIGNMENT_STATUSES]),
  )})`;
  return and(
    gt(shift.startTime, toDate({ instant: at })),
    sql`exists (select 1 from ${shiftRequirement} where ${and(
      eq(shiftRequirement.shiftId, shift.id),
      sql`${shiftRequirement.peopleNeeded} > ${filled}`,
    )})`,
  ) as SQL;
}
