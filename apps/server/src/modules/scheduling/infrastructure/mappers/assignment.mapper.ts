import { fromDate } from '@lunalabs/time';
import type { AssignmentId } from '../../domain/branded-ids/assignment-id';
import type { MinistryParticipationId } from '../../domain/branded-ids/ministry-participation-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { ShiftRequirementId } from '../../domain/branded-ids/shift-requirement-id';
import type { AssignmentProps } from '../../domain/entities/assignment';
import { Assignment } from '../../domain/entities/assignment';
import type { MapAssignmentInput } from './assignment.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

export function mapAssignment({
  row,
  eventTimeBlockId,
}: MapAssignmentInput): Assignment {
  const props: AssignmentProps = {
    churchId: row.churchId as ChurchId,
    participationId: row.participationId as MinistryParticipationId,
    shiftId: row.shiftId as ShiftId,
    eventTimeBlockId: (eventTimeBlockId ?? row.shiftId) as EventTimeBlockId,
    volunteerId: row.volunteerId as VolunteerId | null,
    roleId: row.roleId as RoleId,
    shiftRequirementId: row.shiftRequirementId as ShiftRequirementId,
    status: row.status as AssignmentProps['status'],
    reason: row.reason ?? undefined,
    assignedAt: fromDate({ date: row.assignedAt }),
    assignedBy: row.assignedBy ? (row.assignedBy as UserId) : undefined,
  };

  return new Assignment({ props, id: row.id as AssignmentId });
}
