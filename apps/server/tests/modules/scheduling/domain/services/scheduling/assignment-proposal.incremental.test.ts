import { addMinutes, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import {
  eligiblePlacements,
  updatePlacements,
} from '@/modules/scheduling/domain/services/scheduling/assignment-proposal';
import type {
  Candidate,
  OpenNeed,
  Placement,
} from '@/modules/scheduling/domain/services/scheduling/assignment-proposal.types';
import {
  testRequirement,
  testShift,
} from '@/tests/test-support/scheduling-entities';

/**
 * ADR 0021: the proposal keeps its eligible pairs incrementally. After any
 * sequence of placements, the kept pairs must equal a full recheck. Covers
 * today's rules only, not a rule that reads another Volunteer's Assignments
 * (left for when one is real, ADR 0021).
 */

/** Deterministic PRNG (mulberry32), so a failure reproduces from its seed. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROLES = ['r1', 'r2', 'r3'] as RoleId[];
const DAY = parseInstant({ value: '2027-02-07T08:00:00.000Z' });

function generated(seed: number) {
  const next = random(seed);
  const pick = <T>(items: T[]): T =>
    items[Math.floor(next() * items.length)] as T;
  // Shifts within one day, 1-3 h long, so some overlap, some touch, some don't.
  const shifts = Array.from({ length: 8 }, (_, index) => {
    const startTime = addMinutes({
      instant: DAY,
      minutes: Math.floor(next() * 20) * 30,
    });
    return testShift({
      id: `s${index}`,
      startTime,
      endTime: addMinutes({
        instant: startTime,
        minutes: 60 * (1 + Math.floor(next() * 3)),
      }),
    });
  });
  const needs: OpenNeed[] = Array.from({ length: 12 }, (_, index) => {
    const shift = pick(shifts);
    const peopleNeeded = 1 + Math.floor(next() * 3);
    return {
      requirement: testRequirement({
        id: `n${index}`,
        shiftId: shift.id,
        roleId: pick(ROLES),
        peopleNeeded,
      }),
      shift,
      remaining: Math.floor(next() * (peopleNeeded + 1)),
    };
  });
  const candidates: Candidate[] = Array.from({ length: 15 }, (_, index) => ({
    volunteer: {
      volunteerId: `v${index}` as VolunteerId,
      roleIds: ROLES.filter(() => next() < 0.5),
      availability: next() < 0.85 ? 'confirmed' : 'not_confirmed',
      unavailableShiftIds: shifts
        .filter(() => next() < 0.15)
        .map(({ id }) => id as ShiftId),
    },
    bookedShifts: shifts.filter(() => next() < 0.1),
    cycleAssignmentCount: 0,
  }));
  return { next, needs, candidates };
}

const keys = (placements: Placement[]): string[] =>
  placements
    .map(
      ({ candidate, need }) =>
        `${candidate.volunteer.volunteerId}:${need.requirement.id}`,
    )
    .sort();

describe('the proposal keeps its eligible pairs incrementally (ADR 0021)', () => {
  it('equals a full recheck after every placement, on 300 generated Schedules', () => {
    const now = addMinutes({ instant: DAY, minutes: -60 });
    let placementsMade = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { next, needs, candidates } = generated(seed);
      let placements = eligiblePlacements({ candidates, needs, now });
      while (placements.length > 0) {
        const placed = placements[
          Math.floor(next() * placements.length)
        ] as Placement;
        placed.need.remaining -= 1;
        placed.candidate.bookedShifts.push(placed.need.shift);
        placed.candidate.cycleAssignmentCount += 1;
        placements = updatePlacements({ placements, placed, needs, now });
        expect(keys(placements), `seed ${seed}`).toEqual(
          keys(eligiblePlacements({ candidates, needs, now })),
        );
        placementsMade += 1;
      }
    }
    // The generator must actually exercise the update, not end at once.
    expect(placementsMade).toBeGreaterThan(1000);
  });
});
