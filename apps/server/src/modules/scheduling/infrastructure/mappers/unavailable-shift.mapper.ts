import { fromDate } from '@lunalabs/time';
import type { AvailabilityCheckId } from '../../domain/branded-ids/availability-check-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { UnavailableShiftProps } from '../../domain/entities/unavailable-shift';
import { UnavailableShift } from '../../domain/entities/unavailable-shift';
import type { MapUnavailableShiftInput } from './unavailable-shift.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

export function mapUnavailableShift({
  row,
  joined,
}: MapUnavailableShiftInput): UnavailableShift {
  const props: UnavailableShiftProps = {
    churchId: row.churchId as ChurchId,
    availabilityCheckId: row.availabilityCheckId as AvailabilityCheckId,
    shiftId: row.shiftId as ShiftId,
    volunteerId: joined.volunteerId as VolunteerId,
    shiftStartTime: fromDate({ date: joined.shiftStartTime }),
    shiftEndTime: fromDate({ date: joined.shiftEndTime }),
  };

  return new UnavailableShift({
    props,
    id: row.id,
    createdAt: row.createdAt,
  });
}
