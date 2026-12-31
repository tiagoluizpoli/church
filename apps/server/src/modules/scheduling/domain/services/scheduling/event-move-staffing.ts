import { addMilliseconds } from '@lunalabs/time';
import type {
  FindMoveClashesInput,
  MoveClash,
} from './event-move-staffing.types';
import { overlaps } from '@/modules/core/domain/services/planning/event-move';

export function findMoveClashes({
  deltaMs,
  scopeAssignments,
  candidates,
}: FindMoveClashesInput): MoveClash[] {
  const clashes: MoveClash[] = [];
  for (const assignment of scopeAssignments) {
    const { volunteerId, volunteerName } = assignment;
    // A place whose Person deleted their account books nobody.
    if (volunteerId === null || volunteerName === null) continue;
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
        candidate.volunteerId === volunteerId &&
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
