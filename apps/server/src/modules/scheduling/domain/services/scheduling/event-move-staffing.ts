import { addMilliseconds } from '@lunalabs/time';
import { overlaps } from '../planning/event-move';
import type {
  FindMoveClashesInput,
  MoveClash,
} from './event-move-staffing.types';

export function findMoveClashes({
  deltaMs,
  scopeAssignments,
  candidates,
}: FindMoveClashesInput): MoveClash[] {
  const clashes: MoveClash[] = [];
  for (const assignment of scopeAssignments) {
    const proposed = {
      start: addMilliseconds({
        instant: assignment.shiftStart,
        milliseconds: deltaMs,
      }),
      end: addMilliseconds({
        instant: assignment.shiftEnd,
        milliseconds: deltaMs,
      }),
    };
    const clashing = candidates.some(
      (candidate) =>
        candidate.volunteerId === assignment.volunteerId &&
        overlaps({
          left: proposed,
          right: { start: candidate.shiftStart, end: candidate.shiftEnd },
        }),
    );
    if (!clashing) continue;
    const {
      assignmentId,
      eventTimeBlockId,
      shiftId,
      volunteerId,
      volunteerName,
      ministryId,
      ministryName,
    } = assignment;
    clashes.push({
      assignmentId,
      eventTimeBlockId,
      shiftId,
      volunteerId,
      volunteerName,
      ministryId,
      ministryName,
      proposedStart: proposed.start,
      proposedEnd: proposed.end,
    });
  }
  return clashes;
}
