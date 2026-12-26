import { type Instant, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { kidsFebruary2027Input } from './kids-february-2027-input';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import type { Shift } from '@/modules/scheduling/domain/entities/shift';
import { findAssignmentRefusal } from '@/modules/scheduling/domain/services/scheduling/assignment-eligibility';
import {
  ASSIGNMENT_REFUSAL_OPTIONS,
  type EligibilityCheck,
} from '@/modules/scheduling/domain/services/scheduling/assignment-eligibility.types';
import { proposeAssignments } from '@/modules/scheduling/domain/services/scheduling/assignment-proposal';
import type {
  AssignmentProposal,
  ProposalVolunteer,
  ProposeAssignmentsInput,
  ProposedAddition,
} from '@/modules/scheduling/domain/services/scheduling/assignment-proposal.types';
import {
  testRequirement,
  testShift,
} from '@/tests/test-support/scheduling-entities';

/**
 * Golden output of the proposal (#1487 P26): the exact additions, reasons,
 * gaps and per-pair refusals, captured from the code before the speed work,
 * so a faster proposal must decide exactly as the old one did.
 */

const LETTERS = 'ABCDEFGHIJK';

function renderProposal({
  additions,
  gaps,
  excludedUnconfirmedCount,
  emptyReason,
}: AssignmentProposal): string[] {
  return [
    `additions (${additions.length})`,
    ...additions.map(
      ({ volunteerId, shiftRequirementId, shiftId, reason }, index) =>
        `  ${String(index + 1).padStart(3, '0')} ${volunteerId} ${shiftRequirementId} ${shiftId}` +
        ` shifts=${reason.eligibleShiftCount}` +
        ` candidates=${reason.needCandidateCount} ${reason.decidedBy}`,
    ),
    `gaps (${gaps.length})`,
    ...gaps.map(
      ({ shiftRequirementId, shiftId, remaining }) =>
        `  ${shiftRequirementId} ${shiftId} remaining=${remaining}`,
    ),
    `excludedUnconfirmedCount ${excludedUnconfirmedCount}`,
    `emptyReason ${emptyReason}`,
  ];
}

interface RefusalGridInput {
  input: ProposeAssignmentsInput;
  check: EligibilityCheck;
  additions: ProposedAddition[];
}

/** One row per Volunteer, one letter per need: the refusal that takes precedence. */
function refusalGrid({ input, check, additions }: RefusalGridInput): string[] {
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

  return input.volunteers.map((volunteer) => {
    const letters = input.needs.map((requirement) => {
      const shift = shiftById.get(requirement.shiftId as ShiftId) as Shift;
      const refusal = findAssignmentRefusal({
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
      });
      return refusal === null
        ? '.'
        : LETTERS[ASSIGNMENT_REFUSAL_OPTIONS.indexOf(refusal)];
    });
    return `  ${volunteer.volunteerId} ${letters.join('')}`;
  });
}

describe('proposeAssignments golden output', () => {
  it('decides the seed-shaped Kids February 2027 Schedule exactly as before', async () => {
    const proposal = proposeAssignments(kidsFebruary2027Input());
    const input = kidsFebruary2027Input();
    const grid = (check: EligibilityCheck, additions: ProposedAddition[]) =>
      refusalGrid({ input, check, additions });

    const golden = [
      ...renderProposal(proposal),
      'refusals: "." eligible, else the refusal that takes precedence:',
      ...ASSIGNMENT_REFUSAL_OPTIONS.map(
        (refusal, index) => `  ${LETTERS[index]} ${refusal}`,
      ),
      `needs, in column order: ${input.needs.map(({ id }) => id).join(' ')}`,
      'proposal check, before the additions',
      ...grid('proposal', []),
      'proposal check, after the additions',
      ...grid('proposal', proposal.additions),
      'manual check, after the additions',
      ...grid('manual', proposal.additions),
    ];

    await expect(`${golden.join('\n')}\n`).toMatchFileSnapshot(
      './kids-february-2027-proposal.golden.txt',
    );
  });
});

// ── Small edge shapes, exact output ─────────────────────────────────────────

const ROLE = 'role-kids' as RoleId;
const at = (hour: number): Instant =>
  parseInstant({
    value: `2027-02-07T${String(hour).padStart(2, '0')}:00:00.000Z`,
  });
const shift = (id: string, from: number, to: number): Shift =>
  testShift({ id, startTime: at(from), endTime: at(to) });
const confirmed = (
  id: string,
  roleIds: RoleId[] = [ROLE],
): ProposalVolunteer => ({
  volunteerId: id as VolunteerId,
  roleIds,
  availability: 'confirmed',
  unavailableShiftIds: [],
});

describe('proposeAssignments golden edge shapes', () => {
  it('breaks full ties by Volunteer id, then Shift start, then need id', () => {
    const proposal = proposeAssignments({
      now: at(0),
      shifts: [shift('s-late', 12, 14), shift('s-early', 9, 11)],
      cancelledShiftIds: [],
      needs: [
        testRequirement({ id: 'n-late', shiftId: 's-late', roleId: ROLE }),
        testRequirement({ id: 'n-early-b', shiftId: 's-early', roleId: ROLE }),
        testRequirement({ id: 'n-early-a', shiftId: 's-early', roleId: ROLE }),
      ],
      volunteers: [confirmed('v-c'), confirmed('v-a'), confirmed('v-b')],
      assignments: [],
    });

    expect(proposal).toEqual(EXPECTED_TIES);
  });

  it('skips the started Shift and never double-books, but allows back-to-back', () => {
    const proposal = proposeAssignments({
      now: at(8),
      shifts: [
        shift('s-started', 8, 10),
        shift('s-first', 10, 12),
        shift('s-overlapping', 11, 13),
        shift('s-back-to-back', 12, 14),
      ],
      cancelledShiftIds: [],
      needs: ['s-started', 's-first', 's-overlapping', 's-back-to-back'].map(
        (shiftId) =>
          testRequirement({ id: `n-${shiftId}`, shiftId, roleId: ROLE }),
      ),
      volunteers: [confirmed('v-only')],
      assignments: [],
    });

    expect(proposal).toEqual(EXPECTED_OVERLAPS);
  });

  it('explains an empty proposal when no candidate can serve', () => {
    const input = {
      now: at(0),
      shifts: [shift('s-one', 9, 11)],
      cancelledShiftIds: [],
      needs: [
        testRequirement({
          id: 'n-one',
          shiftId: 's-one',
          roleId: ROLE,
          peopleNeeded: 2,
        }),
      ],
      assignments: [],
    };
    const unconfirmed: ProposalVolunteer = {
      ...confirmed('v-unconfirmed'),
      availability: 'not_confirmed',
    };

    expect(proposeAssignments({ ...input, volunteers: [] })).toEqual(
      EXPECTED_NO_CANDIDATES,
    );
    expect(
      proposeAssignments({
        ...input,
        volunteers: [unconfirmed, confirmed('v-unqualified', [])],
      }),
    ).toEqual(EXPECTED_NO_QUALIFIED_CANDIDATES);
  });
});

const reason = (
  eligibleShiftCount: number,
  needCandidateCount: number,
  decidedBy: ProposedAddition['reason']['decidedBy'],
) => ({ eligibleShiftCount, needCandidateCount, decidedBy });
const addition = (
  volunteerId: string,
  shiftRequirementId: string,
  shiftId: string,
  why: ProposedAddition['reason'],
) => ({ volunteerId, shiftRequirementId, shiftId, reason: why });

const EXPECTED_TIES = {
  additions: [
    addition('v-a', 'n-early-a', 's-early', reason(2, 3, 'stable_order')),
    addition('v-a', 'n-late', 's-late', reason(1, 3, 'fewest_eligible_shifts')),
    addition('v-b', 'n-early-b', 's-early', reason(1, 2, 'stable_order')),
  ],
  gaps: [],
  excludedUnconfirmedCount: 0,
  emptyReason: null,
};
const EXPECTED_OVERLAPS = {
  additions: [
    addition('v-only', 'n-s-first', 's-first', reason(3, 1, 'only_candidate')),
    addition(
      'v-only',
      'n-s-back-to-back',
      's-back-to-back',
      reason(1, 1, 'only_candidate'),
    ),
  ],
  gaps: [
    {
      shiftRequirementId: 'n-s-overlapping',
      shiftId: 's-overlapping',
      remaining: 1,
    },
  ],
  excludedUnconfirmedCount: 0,
  emptyReason: null,
};
const EXPECTED_NO_CANDIDATES = {
  additions: [],
  gaps: [{ shiftRequirementId: 'n-one', shiftId: 's-one', remaining: 2 }],
  excludedUnconfirmedCount: 0,
  emptyReason: 'no_confirmed_responses',
};
const EXPECTED_NO_QUALIFIED_CANDIDATES = {
  ...EXPECTED_NO_CANDIDATES,
  excludedUnconfirmedCount: 1,
  emptyReason: 'no_eligible_placements',
};
