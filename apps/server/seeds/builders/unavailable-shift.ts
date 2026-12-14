import { availabilityCheck, unavailableShift } from '@church/db';
import { type Instant, toDate } from '@lunalabs/time';
import type { SeedWriter } from '../recipe';
import {
  requireInsertedRow,
  requireInsertedRows,
} from './require-inserted-row';

/**
 * Direct-state builders for a requested availability round: the check one
 * Ministry Membership answers per Cycle, and the unavailable shifts
 * hanging off it (a Volunteer is available unless marked).
 */

export type SeededAvailabilityCheck = typeof availabilityCheck.$inferSelect;
export type SeededUnavailableShift = typeof unavailableShift.$inferSelect;

export interface BuildConfirmedAvailabilityCheckInput {
  db: SeedWriter;
  churchId: string;
  cycleId: string;
  ministryMembershipId: string;
  id: string;
  /** Explicit, so a graph never depends on the wall clock at load time. */
  confirmedAt: Instant;
}

/** A check the Volunteer has answered, with or without unavailable shifts. */
export async function buildConfirmedAvailabilityCheck({
  db,
  churchId,
  cycleId,
  ministryMembershipId,
  id,
  confirmedAt,
}: BuildConfirmedAvailabilityCheckInput): Promise<SeededAvailabilityCheck> {
  const [seeded] = await buildConfirmedAvailabilityChecks({
    db,
    churchId,
    cycleId,
    confirmedAt,
    checks: [{ ministryMembershipId, id }],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Availability Check ${id}`,
  });
}

/** One Ministry Membership's answered check in a round. */
export interface ConfirmedAvailabilityCheckSeed {
  ministryMembershipId: string;
  id: string;
}

export interface BuildConfirmedAvailabilityChecksInput {
  db: SeedWriter;
  churchId: string;
  cycleId: string;
  /** Explicit, so a graph never depends on the wall clock at load time. */
  confirmedAt: Instant;
  checks: readonly ConfirmedAvailabilityCheckSeed[];
}

/** A Cycle's answered checks in one statement, returned in the order given. */
export async function buildConfirmedAvailabilityChecks({
  db,
  churchId,
  cycleId,
  confirmedAt,
  checks,
}: BuildConfirmedAvailabilityChecksInput): Promise<SeededAvailabilityCheck[]> {
  if (checks.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(availabilityCheck)
      .values(
        checks.map((check) => ({
          id: check.id,
          churchId,
          cycleId,
          ministryMembershipId: check.ministryMembershipId,
          state: 'confirmed' as const,
          confirmedAt: toDate({ instant: confirmedAt }),
        })),
      )
      .returning(),
    expected: checks.length,
    description: 'Availability Checks',
  });
}

export interface BuildUnavailableShiftInput {
  db: SeedWriter;
  churchId: string;
  availabilityCheckId: string;
  shiftId: string;
  id?: string;
}

/** The Volunteer cannot serve this Shift. */
export async function buildUnavailableShift({
  db,
  churchId,
  ...mark
}: BuildUnavailableShiftInput): Promise<SeededUnavailableShift> {
  const [seeded] = await buildUnavailableShifts({
    db,
    churchId,
    marks: [mark],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Unavailable shift ${mark.id}`,
  });
}

/** One unavailable Shift of a set, without the writer and Church they share. */
export type UnavailableShiftSeed = Omit<
  BuildUnavailableShiftInput,
  'db' | 'churchId'
>;

export interface BuildUnavailableShiftsInput {
  db: SeedWriter;
  churchId: string;
  marks: readonly UnavailableShiftSeed[];
}

/** Unavailable Shifts in one statement, returned in the order given. */
export async function buildUnavailableShifts({
  db,
  churchId,
  marks,
}: BuildUnavailableShiftsInput): Promise<SeededUnavailableShift[]> {
  if (marks.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(unavailableShift)
      .values(marks.map((mark) => ({ ...mark, churchId })))
      .returning(),
    expected: marks.length,
    description: 'Unavailable shifts',
  });
}

export type AvailabilityCheckState = SeededAvailabilityCheck['state'];

export interface BuildAvailabilityCheckInput {
  db: SeedWriter;
  churchId: string;
  cycleId: string;
  ministryMembershipId: string;
  id?: string;
  /** Left to the column default (pending) when a fixture does not care. */
  state?: AvailabilityCheckState;
  /** Withdrawn by the end of its Ministry Membership; never actionable again. */
  withdrawnAt?: Instant;
}

/** A Ministry Membership's Availability Check, not yet answered unless `state` says so. */
export async function buildAvailabilityCheck({
  db,
  churchId,
  cycleId,
  ministryMembershipId,
  id,
  state,
  withdrawnAt,
}: BuildAvailabilityCheckInput): Promise<SeededAvailabilityCheck> {
  return requireInsertedRow({
    rows: await db
      .insert(availabilityCheck)
      .values({
        id,
        churchId,
        cycleId,
        ministryMembershipId,
        state,
        withdrawnAt: withdrawnAt && toDate({ instant: withdrawnAt }),
      })
      .returning(),
    description: `Availability Check for ${ministryMembershipId}`,
  });
}
