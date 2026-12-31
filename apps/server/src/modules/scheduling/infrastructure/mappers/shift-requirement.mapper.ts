import type { MinistryParticipationId } from '../../domain/branded-ids/ministry-participation-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type {
  ShiftRequirementId,
  ShiftRequirementProps,
} from '../../domain/entities/shift-requirement';
import { ShiftRequirement } from '../../domain/entities/shift-requirement';
import type { MapShiftRequirementInput } from './shift-requirement.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';

export function mapShiftRequirement({
  row,
  eventTimeBlockId,
  sectorName,
}: MapShiftRequirementInput): ShiftRequirement {
  const props: ShiftRequirementProps = {
    churchId: row.churchId as ChurchId,
    participationId: row.participationId as MinistryParticipationId,
    shiftId: row.shiftId as ShiftId,
    eventTimeBlockId: (eventTimeBlockId ?? row.shiftId) as EventTimeBlockId,
    roleId: row.roleId as RoleId,
    sectorId: row.sectorId as SectorId,
    sectorName,
    peopleNeeded: row.peopleNeeded,
    notes: row.notes ?? undefined,
  };

  return new ShiftRequirement({ props, id: row.id as ShiftRequirementId });
}
