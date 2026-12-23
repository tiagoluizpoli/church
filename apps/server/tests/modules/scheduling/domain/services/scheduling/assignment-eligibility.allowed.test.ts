import { describe, expect, it } from 'vitest';
import { kidsFebruary2027Input } from './kids-february-2027-input';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import type { Shift } from '@/modules/scheduling/domain/entities/shift';
import {
  findAssignmentRefusal,
  isAssignmentAllowed,
} from '@/modules/scheduling/domain/services/scheduling/assignment-eligibility';
import type { FindAssignmentRefusalInput } from '@/modules/scheduling/domain/services/scheduling/assignment-eligibility.types';
import { proposeAssignments } from '@/modules/scheduling/domain/services/scheduling/assignment-proposal';
import type { ProposedAddition } from '@/modules/scheduling/domain/services/scheduling/assignment-proposal.types';

/** Every Volunteer × need of the golden Kids input under one check. */
function pairs(
  check: FindAssignmentRefusalInput['check'],
  additions: ProposedAddition[],
): FindAssignmentRefusalInput[] {
  const input = kidsFebruary2027Input();
  const shiftById = new Map(input.shifts.map((shift) => [shift.id, shift]));
  const cancelled = new Set(input.cancelledShiftIds);
  const booked = new Map<string, Shift[]>();
  const filled = new Map<string, number>();
  // A place a deleted account holds fills its need and books nobody.
  const book = (
    volunteerId: string | null,
    shift: Shift,
    needId: string,
  ): void => {
    if (volunteerId !== null)
      booked.set(volunteerId, [...(booked.get(volunteerId) ?? []), shift]);
    filled.set(needId, (filled.get(needId) ?? 0) + 1);
  };
  for (const { assignment, shift } of input.assignments)
    book(assignment.volunteerId, shift, assignment.shiftRequirementId);
  for (const { volunteerId, shiftId, shiftRequirementId } of additions)
    book(volunteerId, shiftById.get(shiftId) as Shift, shiftRequirementId);

  return input.volunteers.flatMap((volunteer) =>
    input.needs.map((requirement) => {
      const shift = shiftById.get(requirement.shiftId as ShiftId) as Shift;
      return {
        check,
        eligibility: {
          now: input.now,
          shift,
          requirement,
          bookings: booked.get(volunteer.volunteerId) ?? [],
          facts: {
            cancelledBy: cancelled.has(shift.id) ? 'event_time_block' : null,
            isMember: true,
            roleIds: volunteer.roleIds,
            availability: volunteer.availability,
            unavailableShiftIds: volunteer.unavailableShiftIds,
            filled: filled.get(requirement.id) ?? 0,
          },
        },
      };
    }),
  );
}

describe('isAssignmentAllowed', () => {
  const { additions } = proposeAssignments(kidsFebruary2027Input());

  for (const check of ['manual', 'move', 'proposal'] as const)
    it(`allows exactly the pairs ${check} finds no refusal for`, () => {
      const checked = [...pairs(check, []), ...pairs(check, additions)];
      const refused = checked.map((input) => findAssignmentRefusal(input));

      expect(checked.map((input) => isAssignmentAllowed(input))).toEqual(
        refused.map((refusal) => refusal === null),
      );
      // Both answers occur, so the comparison means something.
      expect(new Set(refused.map((refusal) => refusal === null)).size).toBe(2);
    });
});
