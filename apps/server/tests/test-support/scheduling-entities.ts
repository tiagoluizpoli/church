import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import type { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { Assignment } from '@/modules/scheduling/domain/entities/assignment';
import { Shift } from '@/modules/scheduling/domain/entities/shift';
import { ShiftRequirement } from '@/modules/scheduling/domain/entities/shift-requirement';

/** Scheduling entities for pure tests; the ids they do not care about are fixed. */

const churchId = 'church' as ChurchId;
const participationId = 'participation' as MinistryParticipationId;
const eventTimeBlockId = 'block' as EventTimeBlockId;

export interface TestShiftInput {
  id: string;
  startTime: Instant;
  endTime: Instant;
}

export function testShift({ id, startTime, endTime }: TestShiftInput): Shift {
  return new Shift({
    id,
    props: { churchId, participationId, eventTimeBlockId, startTime, endTime },
  });
}

export interface TestRequirementInput {
  id: string;
  shiftId: string;
  roleId: RoleId;
  peopleNeeded?: number;
}

export function testRequirement({
  id,
  shiftId,
  roleId,
  peopleNeeded = 1,
}: TestRequirementInput): ShiftRequirement {
  return new ShiftRequirement({
    id,
    props: {
      churchId,
      participationId,
      eventTimeBlockId,
      shiftId,
      roleId,
      sectorId: 'sector' as SectorId,
      sectorName: 'Sector',
      peopleNeeded,
    },
  });
}

export interface TestAssignmentInput {
  volunteerId: string;
  shiftId: string;
  shiftRequirementId: string;
  roleId?: RoleId;
}

export function testAssignment({
  volunteerId,
  shiftId,
  shiftRequirementId,
  roleId = 'role' as RoleId,
}: TestAssignmentInput): Assignment {
  return new Assignment({
    id: `${volunteerId}@${shiftRequirementId}`,
    props: {
      churchId,
      participationId,
      eventTimeBlockId,
      shiftId,
      volunteerId,
      roleId,
      shiftRequirementId,
      status: 'pending',
    },
  });
}
