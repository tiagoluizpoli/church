import { NotFoundError } from '@church/core';
import type { Instant } from '@church/time';
import type {
  AssignmentId,
  EventId,
  RoleId,
  SectorId,
  ShiftId,
} from './branded-ids';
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
  swapRequestCovered?: boolean;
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
