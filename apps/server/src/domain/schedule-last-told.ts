import { NotFoundError } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from './branded-ids/assignment-id';
import type { EventId } from './branded-ids/event-id';
import type { RoleId } from './branded-ids/role-id';
import type { SectorId } from './branded-ids/sector-id';
import type { ShiftId } from './branded-ids/shift-id';
import type { Assignment } from './entities/assignment';
import type { Event } from './entities/event';
import type { Role } from './entities/role';
import type { Shift } from './entities/shift';
import type { ShiftRequirement } from './entities/shift-requirement';

/** Facts communicated about one Assignment, frozen for later net comparisons. */
export interface ScheduleAssignmentSnapshot {
  assignmentId: AssignmentId;
  shiftId: ShiftId;
  eventId: EventId;
  eventTitle: string;
  eventStart: Instant;
  eventEnd: Instant;
  startsAt: Instant;
  endsAt: Instant;
  roleId: RoleId;
  roleName: string;
  sectorId: SectorId;
  sectorName: string;
}

export interface ToAssignmentSnapshotInput {
  assignment: Assignment;
  event: Event;
  shift: Shift | undefined;
  requirement: ShiftRequirement | undefined;
  role: Role;
}

/** The Assignment's facts as a Volunteer is told them. */
export function toAssignmentSnapshot({
  assignment,
  event,
  shift,
  requirement,
  role,
}: ToAssignmentSnapshotInput): ScheduleAssignmentSnapshot {
  if (!shift || !requirement)
    throw new NotFoundError('Assignment Shift or requirement not found');
  return {
    assignmentId: assignment.id,
    shiftId: shift.id,
    eventId: event.id,
    eventTitle: event.title,
    eventStart: event.start,
    eventEnd: event.end,
    startsAt: shift.startTime,
    endsAt: shift.endTime,
    roleId: role.id,
    roleName: role.name,
    sectorId: requirement.sectorId,
    sectorName: requirement.sectorName,
  };
}
