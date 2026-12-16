import { fromDate } from '@lunalabs/time';
import type { AssignmentId } from '../../domain/branded-ids/assignment-id';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { EventTimeBlockId } from '../../domain/branded-ids/event-time-block-id';
import type { MinistryParticipationId } from '../../domain/branded-ids/ministry-participation-id';
import type { RoleId } from '../../domain/branded-ids/role-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { ShiftRequirementId } from '../../domain/branded-ids/shift-requirement-id';
import type { UserId } from '../../domain/branded-ids/user-id';
import type { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type { AssignmentProps } from '../../domain/entities/assignment';
import { Assignment } from '../../domain/entities/assignment';
import type { MapAssignmentInput } from './assignment.mapper.types';

export function mapAssignment({
  row,
  eventTimeBlockId,
}: MapAssignmentInput): Assignment {
  const props: AssignmentProps = {
    churchId: row.churchId as ChurchId,
    participationId: row.participationId as MinistryParticipationId,
    shiftId: row.shiftId as ShiftId,
    eventTimeBlockId: (eventTimeBlockId ?? row.shiftId) as EventTimeBlockId,
    volunteerId: row.volunteerId as VolunteerId,
    roleId: row.roleId as RoleId,
    shiftRequirementId: row.shiftRequirementId as ShiftRequirementId,
    status: row.status as AssignmentProps['status'],
    reason: row.reason ?? undefined,
    assignedAt: fromDate({ date: row.assignedAt }),
    assignedBy: row.assignedBy ? (row.assignedBy as UserId) : undefined,
  };

  return new Assignment({ props, id: row.id as AssignmentId });
}
