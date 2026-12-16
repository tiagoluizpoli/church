import { StaffedEventTimeBlockDropError } from '../../errors/staffed-event-time-block-drop';
import type { AssertNoStaffedDropInput } from './event-edit-staffing.types';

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
