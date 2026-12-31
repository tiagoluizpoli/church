import { createHash } from 'node:crypto';
import { compareInstants } from '@lunalabs/time';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { ShiftRequirementId } from '../../branded-ids/shift-requirement-id';
import { isAssignmentAllowed, isShiftOpen } from './assignment-eligibility';
import type {
  AssignmentProposal,
  BookInput,
  Booking,
  BookingsInput,
  Candidate,
  CandidatesInput,
  Choice,
  ChooseInput,
  CompareInput,
  DecidingRuleInput,
  EligibilityInput,
  EmptyProposalReason,
  EmptyReasonInput,
  FindStaleAdditionsInput,
  NeedStanding,
  OpenNeed,
  OpenNeedsInput,
  Placement,
  PlacementsInput,
  ProposalReviewTokenInput,
  ProposeAssignmentsInput,
  ProposedAddition,
  RankInput,
  RankingRule,
  ReviewedAddition,
  UpdatePlacementsInput,
  VolunteerDecidingRule,
  VolunteerStanding,
} from './assignment-proposal.types';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

/**
 * Assignment proposal for one Schedule (#855): deterministic greedy selection
 * over scheduling facts. Pure — it never reads or writes the database; the
 * application loads the facts, authorizes, and (later) persists approved
 * additions after its own transactional validation.
 *
 * Apply (ADR 0013) re-runs the same eligibility rules over freshly loaded
 * facts through `findStaleAdditions`, and binds approval to the reviewed pairs
 * through `proposalReviewTokenFor`.
 *
 * Organization: the shared Assignment eligibility module
 * (`assignment-eligibility.ts`) decides whether a Volunteer may fill a need at
 * all; the two ranking lists below decide who goes first and where. Change
 * policy by editing those lists, not the loop. The loop keeps the eligible
 * pairs incrementally (ADR 0021): a new eligibility rule must read only the
 * Volunteer's own bookings, the need's own fill or facts fixed for the run.
 */

export const VOLUNTEER_DECIDING_RULE_OPTIONS = [
  'only_candidate',
  'fewest_eligible_shifts',
  'fewest_cycle_assignments',
  'stable_order',
] as const;

export const EMPTY_PROPOSAL_REASON_OPTIONS = [
  'no_open_needs',
  'no_confirmed_responses',
  'no_eligible_placements',
] as const;

// ── Eligibility (mandatory; independent of ranking) ─────────────────────────

/** The proposal's rule list of the shared Assignment eligibility module. */
function isEligible({ candidate, need, now }: EligibilityInput): boolean {
  const { volunteer, bookedShifts } = candidate;
  const { requirement, shift } = need;
  return isAssignmentAllowed({
    check: 'proposal',
    eligibility: {
      now,
      shift,
      requirement,
      bookings: bookedShifts,
      facts: {
        // Open needs only: their Shifts are not cancelled.
        cancelledBy: null,
        // Candidates are the Ministry's active, asked members.
        isMember: true,
        roleIds: volunteer.roleIds,
        availability: volunteer.availability,
        unavailableShiftIds: volunteer.unavailableShiftIds,
        filled: requirement.peopleNeeded - need.remaining,
      },
    },
  });
}

// ── Ranking (policy; edit these lists to change priority) ───────────────────

/** Ids compare by code unit, never by locale, so order is reproducible. */
function compareIds({ left, right }: CompareInput<string>): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** Volunteer scarcity first: who has the fewest places left to serve. */
const VOLUNTEER_RANKING: RankingRule<
  VolunteerStanding,
  Exclude<VolunteerDecidingRule, 'only_candidate'>
>[] = [
  {
    name: 'fewest_eligible_shifts',
    compare: ({ left, right }) =>
      left.eligibleShiftCount - right.eligibleShiftCount,
  },
  {
    name: 'fewest_cycle_assignments',
    compare: ({ left, right }) =>
      left.cycleAssignmentCount - right.cycleAssignmentCount,
  },
  {
    name: 'stable_order',
    compare: ({ left, right }) =>
      compareIds({ left: left.volunteerId, right: right.volunteerId }),
  },
];

/** Then, for that Volunteer, the need fewest others could fill. */
const NEED_RANKING: RankingRule<NeedStanding>[] = [
  {
    name: 'fewest_eligible_volunteers',
    compare: ({ left, right }) => left.candidateCount - right.candidateCount,
  },
  {
    name: 'earliest_shift',
    compare: ({ left, right }) =>
      compareInstants({
        left: left.need.shift.startTime,
        right: right.need.shift.startTime,
      }),
  },
  {
    name: 'stable_order',
    compare: ({ left, right }) =>
      compareIds({
        left: left.need.requirement.id,
        right: right.need.requirement.id,
      }),
  },
];

function rank<T>({ items, rules }: RankInput<T>): T[] {
  return [...items].sort((left, right) => {
    for (const rule of rules) {
      const order = rule.compare({ left, right });
      if (order !== 0) return order;
    }
    return 0;
  });
}

function decidingRule({ ranked }: DecidingRuleInput): VolunteerDecidingRule {
  const [chosen, runnerUp] = ranked;
  if (!(chosen && runnerUp)) return 'only_candidate';
  const rule = VOLUNTEER_RANKING.find(
    ({ compare }) => compare({ left: chosen, right: runnerUp }) !== 0,
  );
  return rule?.name ?? 'stable_order';
}

// ── Composition ─────────────────────────────────────────────────────────────

function bookingsOf({
  assignments,
}: BookingsInput): Map<VolunteerId, Booking[]> {
  const byVolunteer = new Map<VolunteerId, Booking[]>();
  for (const { assignment, shift, inCycle } of assignments) {
    const { volunteerId } = assignment;
    // A place a deleted account holds books nobody who could be proposed.
    if (volunteerId === null) continue;
    const bookings = byVolunteer.get(volunteerId) ?? [];
    bookings.push({ shift, inCycle });
    byVolunteer.set(volunteerId, bookings);
  }
  return byVolunteer;
}

/** Each Volunteer with the Shifts they already serve and their Cycle workload. */
function candidatesOf({
  volunteers,
  assignments,
}: CandidatesInput): Candidate[] {
  const bookings = bookingsOf({ assignments });
  return volunteers.map((volunteer) => {
    const own = bookings.get(volunteer.volunteerId) ?? [];
    return {
      volunteer,
      bookedShifts: own.map(({ shift }) => shift),
      cycleAssignmentCount: own.filter(({ inCycle }) => inCycle).length,
    };
  });
}

/** A proposed or reviewed addition: one more Shift, in the target Cycle. */
function book({ candidate, shift }: BookInput): void {
  candidate.bookedShifts.push(shift);
  candidate.cycleAssignmentCount += 1;
}

function openNeedsOf({ input }: OpenNeedsInput): OpenNeed[] {
  const { now, shifts, cancelledShiftIds, needs, assignments } = input;
  const shiftById = new Map(shifts.map((shift) => [shift.id, shift]));
  const cancelled = new Set(cancelledShiftIds);
  const filled = new Map<ShiftRequirementId, number>();
  for (const { assignment } of assignments) {
    const { shiftRequirementId } = assignment;
    filled.set(shiftRequirementId, (filled.get(shiftRequirementId) ?? 0) + 1);
  }
  return needs.flatMap((requirement) => {
    const shift = requirement.shiftId && shiftById.get(requirement.shiftId);
    if (!shift) return [];
    const cancelledBy = cancelled.has(shift.id) ? 'event_time_block' : null;
    if (!isShiftOpen({ shift, cancelledBy, now })) return [];
    const remaining =
      requirement.peopleNeeded - (filled.get(requirement.id) ?? 0);
    return [{ requirement, shift, remaining: Math.max(remaining, 0) }];
  });
}

/** Every eligible (Volunteer, need) pair: the full check, run once per proposal. */
export function eligiblePlacements({
  candidates,
  needs,
  now,
}: PlacementsInput): Placement[] {
  return candidates.flatMap((candidate) =>
    needs
      .filter((need) => isEligible({ candidate, need, now }))
      .map((need) => ({ candidate, need })),
  );
}

/**
 * The eligible pairs after `placed` was booked, without a full recheck (ADR
 * 0021): every eligibility rule reads only the Volunteer's own bookings, the
 * need's own fill and facts fixed for the run, so only the placed Volunteer's
 * pairs and, once full, the placed need's pairs can change. A rule that reads
 * another Volunteer's Assignments breaks this (not covered yet, see the ADR).
 */
export function updatePlacements({
  placements,
  placed,
  needs,
  now,
}: UpdatePlacementsInput): Placement[] {
  const { candidate, need } = placed;
  const full = need.remaining === 0;
  return [
    ...placements.filter(
      (placement) =>
        placement.candidate !== candidate && !(full && placement.need === need),
    ),
    ...needs
      .filter((open) => isEligible({ candidate, need: open, now }))
      .map((open) => ({ candidate, need: open })),
  ];
}

/** Null when no eligible placement remains. */
function choosePlacement({ placements }: ChooseInput): Choice | null {
  const shiftsByVolunteer = new Map<VolunteerId, Set<ShiftId>>();
  const volunteersByNeed = new Map<ShiftRequirementId, Set<VolunteerId>>();
  for (const { candidate, need } of placements) {
    const { volunteerId } = candidate.volunteer;
    const shiftIds = shiftsByVolunteer.get(volunteerId) ?? new Set();
    shiftsByVolunteer.set(volunteerId, shiftIds.add(need.shift.id));
    const volunteerIds = volunteersByNeed.get(need.requirement.id) ?? new Set();
    volunteersByNeed.set(need.requirement.id, volunteerIds.add(volunteerId));
  }

  const candidates = new Map(
    placements.map(({ candidate }) => [
      candidate.volunteer.volunteerId,
      candidate,
    ]),
  );
  const standings: VolunteerStanding[] = [...candidates.values()].map(
    ({ volunteer, cycleAssignmentCount }) => ({
      volunteerId: volunteer.volunteerId,
      eligibleShiftCount:
        shiftsByVolunteer.get(volunteer.volunteerId)?.size ?? 0,
      cycleAssignmentCount,
    }),
  );
  const rankedVolunteers = rank({ items: standings, rules: VOLUNTEER_RANKING });
  const [chosen] = rankedVolunteers;
  if (!chosen) return null;

  const needStandings: NeedStanding[] = placements
    .filter(
      ({ candidate }) => candidate.volunteer.volunteerId === chosen.volunteerId,
    )
    .map(({ need }) => ({
      need,
      candidateCount: volunteersByNeed.get(need.requirement.id)?.size ?? 0,
    }));
  const [chosenNeed] = rank({ items: needStandings, rules: NEED_RANKING });
  const candidate = candidates.get(chosen.volunteerId);
  if (!(chosenNeed && candidate)) return null;

  return {
    placement: { candidate, need: chosenNeed.need },
    reason: {
      eligibleShiftCount: chosen.eligibleShiftCount,
      needCandidateCount: chosenNeed.candidateCount,
      decidedBy: decidingRule({ ranked: rankedVolunteers }),
    },
  };
}

function explainEmpty({
  needs,
  candidates,
}: EmptyReasonInput): EmptyProposalReason {
  if (!needs.some(({ remaining }) => remaining > 0)) return 'no_open_needs';
  const anyConfirmed = candidates.some(
    ({ volunteer }) => volunteer.availability === 'confirmed',
  );
  return anyConfirmed ? 'no_eligible_placements' : 'no_confirmed_responses';
}

/**
 * Repeat until no eligible placement remains: pick the scarcest Volunteer,
 * place them on their scarcest need, then update the eligible pairs that
 * placement can change (`updatePlacements`). Greedy and deterministic; it
 * does not guarantee maximum coverage.
 */
export function proposeAssignments(
  input: ProposeAssignmentsInput,
): AssignmentProposal {
  const needs = openNeedsOf({ input });
  const candidates = candidatesOf(input);
  const additions: ProposedAddition[] = [];

  let placements = eligiblePlacements({ candidates, needs, now: input.now });
  for (;;) {
    const choice = choosePlacement({ placements });
    if (!choice) break;
    const { candidate, need } = choice.placement;
    const { reason } = choice;
    need.remaining -= 1;
    book({ candidate, shift: need.shift });
    additions.push({
      volunteerId: candidate.volunteer.volunteerId,
      shiftRequirementId: need.requirement.id,
      shiftId: need.shift.id,
      reason,
    });
    placements = updatePlacements({
      placements,
      placed: choice.placement,
      needs,
      now: input.now,
    });
  }

  return {
    additions,
    gaps: needs
      .filter(({ remaining }) => remaining > 0)
      .map(({ requirement, shift, remaining }) => ({
        shiftRequirementId: requirement.id,
        shiftId: shift.id,
        remaining,
      })),
    excludedUnconfirmedCount: input.volunteers.filter(
      ({ availability }) => availability === 'not_confirmed',
    ).length,
    emptyReason:
      additions.length === 0 ? explainEmpty({ needs, candidates }) : null,
  };
}

/**
 * The reviewed pairs that fail a mandatory eligibility rule against current
 * facts, in submission order; earlier pairs count as bookings and filled
 * places for later ones. Ranking is not rechecked.
 */
export function findStaleAdditions({
  facts,
  additions,
}: FindStaleAdditionsInput): ReviewedAddition[] {
  const needs = new Map(
    openNeedsOf({ input: facts }).map((need) => [need.requirement.id, need]),
  );
  const candidates = new Map(
    candidatesOf(facts).map((candidate): [VolunteerId, Candidate] => [
      candidate.volunteer.volunteerId,
      candidate,
    ]),
  );
  return additions.filter(({ volunteerId, shiftRequirementId }) => {
    const need = needs.get(shiftRequirementId);
    const candidate = candidates.get(volunteerId);
    if (!(need && candidate && isEligible({ candidate, need, now: facts.now })))
      return true;
    need.remaining -= 1;
    book({ candidate, shift: need.shift });
    return false;
  });
}

/** Fingerprint of the reviewed scope and pairs (ADR 0013); order-independent. */
export function proposalReviewTokenFor({
  cycleId,
  ministryId,
  additions,
}: ProposalReviewTokenInput): string {
  const pairs = additions
    .map(
      ({ shiftRequirementId, volunteerId }) =>
        `${shiftRequirementId as string}:${volunteerId as string}`,
    )
    .sort();
  const facts = JSON.stringify([cycleId, ministryId, pairs]);
  return createHash('sha256').update(facts).digest('base64url');
}
