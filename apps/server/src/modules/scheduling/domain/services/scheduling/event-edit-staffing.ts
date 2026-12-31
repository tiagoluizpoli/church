import {
  addMilliseconds,
  compareInstants,
  millisecondsBetween,
} from '@lunalabs/time';
import { StaffedEventTimeBlockDropError } from '../../errors/staffed-event-time-block-drop';
import type {
  AssertNoStaffedDropInput,
  FindEditClashesInput,
  FollowInput,
  ProposedAssignment,
  ProposeShiftBoundsInput,
} from './event-edit-staffing.types';
import type { MoveClash } from './event-move-staffing.types';
import { overlaps } from '@/modules/core/domain/services/planning/event-move';
import type {
  InstantBounds,
  InstantPair,
} from '@/modules/core/domain/services/planning/event-move.types';

/** An edit never drops a block holding an active Assignment: removing one is a cancel. */
export function assertNoStaffedDrop({
  proposal,
  scopeAssignments,
}: AssertNoStaffedDropInput): void {
  const staffedBlockIds = scopeAssignments.map(
    ({ eventTimeBlockId }) => eventTimeBlockId,
  );
  const staffedDrop = proposal.eventTimeBlocks.find(
    ({ change, eventTimeBlockId }) =>
      change === 'dropped' &&
      eventTimeBlockId !== undefined &&
      staffedBlockIds.includes(eventTimeBlockId),
  );
  if (staffedDrop?.eventTimeBlockId) {
    throw new StaffedEventTimeBlockDropError({
      eventTimeBlockId: staffedDrop.eventTimeBlockId,
    });
  }
}

const later = ({ left, right }: InstantPair) =>
  compareInstants({ left, right }) >= 0 ? left : right;

/**
 * A Shift follows its block by keeping its share of the block's part still to
 * come: a whole-block Shift stays whole and equal parts stay equal, always
 * inside the new block. A past instant never moves: an ended Shift keeps its
 * times and a running one its start, while its end follows the block.
 */
export function proposeShiftBounds({
  previousBlock,
  proposedBlock,
  shift,
  now,
}: ProposeShiftBoundsInput): InstantBounds {
  const previousFrom = later({ left: previousBlock.start, right: now });
  const proposedFrom = later({ left: proposedBlock.start, right: now });
  const previousLength = millisecondsBetween({
    start: previousFrom,
    end: previousBlock.end,
  });
  const proposedLength = millisecondsBetween({
    start: proposedFrom,
    end: proposedBlock.end,
  });
  // A future instant lies after previousFrom, so previousLength is positive.
  const follow = ({ instant }: FollowInput) =>
    compareInstants({ left: instant, right: now }) <= 0
      ? instant
      : addMilliseconds({
          instant: proposedFrom,
          milliseconds: Math.round(
            (millisecondsBetween({ start: previousFrom, end: instant }) *
              proposedLength) /
              previousLength,
          ),
        });
  return {
    start: follow({ instant: shift.start }),
    end: follow({ instant: shift.end }),
  };
}

/**
 * The Event's Assignments whose retimed Shift would double-book their
 * Volunteer, against the rest of the Church and against each other: of two of
 * the Event's own Assignments that come to overlap, the earlier one is kept.
 */
export function findEditClashes({
  proposal,
  scopeAssignments,
  candidates,
  now,
}: FindEditClashesInput): MoveClash[] {
  const blocks = new Map(
    proposal.eventTimeBlocks.map((block) => [block.eventTimeBlockId, block]),
  );
  const retimed = scopeAssignments.map<ProposedAssignment>((assignment) => {
    const block = blocks.get(assignment.eventTimeBlockId);
    const shift = { start: assignment.shiftStart, end: assignment.shiftEnd };
    // Only a kept block can hold an Assignment: dropping a staffed one is refused.
    const bounds =
      block?.previous && block.proposed
        ? proposeShiftBounds({
            previousBlock: block.previous,
            proposedBlock: block.proposed,
            shift,
            now,
          })
        : shift;
    return { assignment, bounds };
  });
  retimed.sort(
    (left, right) =>
      compareInstants({ left: left.bounds.start, right: right.bounds.start }) ||
      left.assignment.assignmentId.localeCompare(right.assignment.assignmentId),
  );

  const held = candidates.map(({ volunteerId, shiftStart, shiftEnd }) => ({
    volunteerId,
    bounds: { start: shiftStart, end: shiftEnd },
  }));
  const clashes: MoveClash[] = [];
  for (const { assignment, bounds } of retimed) {
    const { volunteerId, volunteerName } = assignment;
    // A place whose Person deleted their account books nobody.
    if (volunteerId === null || volunteerName === null) continue;
    const clashing = held.some(
      (other) =>
        other.volunteerId === volunteerId &&
        overlaps({ left: bounds, right: other.bounds }),
    );
    if (!clashing) {
      held.push({ volunteerId, bounds });
      continue;
    }
    const { shiftStart: _start, shiftEnd: _end, ...identity } = assignment;
    clashes.push({
      ...identity,
      volunteerId,
      volunteerName,
      proposedStart: bounds.start,
      proposedEnd: bounds.end,
    });
  }
  return clashes;
}
