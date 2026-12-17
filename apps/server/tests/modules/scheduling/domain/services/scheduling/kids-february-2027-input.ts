import { readFileSync } from 'node:fs';
import { addMinutes, type Instant, parseInstant } from '@lunalabs/time';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import type { Shift } from '@/modules/scheduling/domain/entities/shift';
import type {
  ProposalAssignment,
  ProposalVolunteer,
  ProposeAssignmentsInput,
} from '@/modules/scheduling/domain/services/scheduling/assignment-proposal.types';
import {
  testAssignment,
  testRequirement,
  testShift,
} from '@/tests/test-support/scheduling-entities';

/**
 * The dev seed's Kids proposal facts for the February 2027 Cycle (anchor
 * 2026-12-08, #1487 P26): 12 Shifts, 48 needs, 144 places, 151 candidates and
 * their 363 Assignments in other Cycles. Captured once from
 * `loadProposalFacts`; ids were renamed in sorted order, so `stable_order`
 * ranks them as it ranked the seed's UUIDs.
 */
interface SeedFacts {
  targetShiftIds: string[];
  /** [id, startTime, endTime], target Shifts and the candidates' booked ones. */
  shifts: [string, string, string][];
  cancelledShiftIds: string[];
  /** [id, shiftId, roleId, peopleNeeded] */
  needs: [string, string, string, number][];
  /** [volunteerId, roleIds, availability, unavailableShiftIds] */
  volunteers: [string, string[], 'confirmed' | 'not_confirmed', string[]][];
  /** [volunteerId, shiftId, shiftRequirementId, inCycle] */
  assignments: [string, string, string, boolean][];
}

const SEED: SeedFacts = JSON.parse(
  readFileSync(
    new URL('./kids-february-2027-facts.json', import.meta.url),
    'utf8',
  ),
);

const instant = (value: string): Instant => parseInstant({ value });

/**
 * The seed facts plus fixed variations the seed lacks, so the run also meets
 * a started Shift, a cancelled one, unconfirmed answers, in-Cycle bookings
 * that fill target needs, and overlapping and back-to-back Shifts elsewhere:
 * - now is the first target Shift's exact start, so it has started;
 * - the last target Shift's EventTimeBlock is cancelled;
 * - every 10th Volunteer (index 9, 19, …) has not confirmed;
 * - every 12th (index 0, 12, …) already holds a need of target Shift
 *   `index / 12 mod 12` for a Role they hold, in this Cycle;
 * - every 7th (index 0, 7, …) serves elsewhere from 1 h after the start of
 *   target Shift `index mod 12`, for 2 h; index 3, 10, … serves elsewhere
 *   for the 2 h right before it (back-to-back, no overlap).
 */
export function kidsFebruary2027Input(): ProposeAssignmentsInput {
  const shiftById = new Map<string, Shift>(
    SEED.shifts.map(([id, start, end]) => [
      id,
      testShift({ id, startTime: instant(start), endTime: instant(end) }),
    ]),
  );
  const shiftOf = (id: string): Shift => {
    const shift = shiftById.get(id);
    if (!shift) throw new Error(`fixture has no Shift ${id}`);
    return shift;
  };
  const targets = SEED.targetShiftIds.map(shiftOf);
  const needs = SEED.needs.map(([id, shiftId, roleId, peopleNeeded]) =>
    testRequirement({ id, shiftId, roleId: roleId as RoleId, peopleNeeded }),
  );

  const volunteers: ProposalVolunteer[] = SEED.volunteers.map(
    ([volunteerId, roleIds, availability, unavailableShiftIds], index) => ({
      volunteerId: volunteerId as ProposalVolunteer['volunteerId'],
      roleIds: roleIds as RoleId[],
      availability: index % 10 === 9 ? 'not_confirmed' : availability,
      unavailableShiftIds: unavailableShiftIds as ShiftId[],
    }),
  );

  const assignments: ProposalAssignment[] = SEED.assignments.map(
    ([volunteerId, shiftId, shiftRequirementId, inCycle]) => ({
      assignment: testAssignment({ volunteerId, shiftId, shiftRequirementId }),
      shift: shiftOf(shiftId),
      inCycle,
    }),
  );
  const elsewhere = (volunteerId: string, startTime: Instant): void => {
    const id = `x-${volunteerId}`;
    assignments.push({
      assignment: testAssignment({
        volunteerId,
        shiftId: id,
        shiftRequirementId: `${id}-need`,
      }),
      shift: testShift({
        id,
        startTime,
        endTime: addMinutes({ instant: startTime, minutes: 120 }),
      }),
      inCycle: true,
    });
  };
  volunteers.forEach(({ volunteerId, roleIds }, index) => {
    const target = targets[index % 12] as Shift;
    if (index % 7 === 0)
      elsewhere(
        volunteerId,
        addMinutes({ instant: target.startTime, minutes: 60 }),
      );
    if (index % 7 === 3)
      elsewhere(
        volunteerId,
        addMinutes({ instant: target.startTime, minutes: -120 }),
      );
    if (index % 12 !== 0) return;
    const held = targets[(index / 12) % 12] as Shift;
    const need = needs.find(
      ({ shiftId, roleId }) => shiftId === held.id && roleIds.includes(roleId),
    );
    if (need)
      assignments.push({
        assignment: testAssignment({
          volunteerId,
          shiftId: held.id,
          shiftRequirementId: need.id,
        }),
        shift: held,
        inCycle: true,
      });
  });

  return {
    now: (targets[0] as Shift).startTime,
    shifts: targets,
    cancelledShiftIds: [
      ...(SEED.cancelledShiftIds as ShiftId[]),
      (targets.at(-1) as Shift).id,
    ],
    needs,
    volunteers,
    assignments,
  };
}
