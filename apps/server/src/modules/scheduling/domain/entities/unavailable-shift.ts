import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import { compareInstants, type Instant } from '@lunalabs/time';
import type { AvailabilityCheckId } from '../branded-ids/availability-check-id';
import type { ShiftId } from '../branded-ids/shift-id';
import type { UnavailableShiftId } from '../branded-ids/unavailable-shift-id';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { InvalidTimeRangeError } from '@/modules/core/domain/errors/invalid-time-range';

/**
 * Unavailable shift: its existence means the volunteer is unavailable for
 * the shift. A volunteer with no unavailable shifts is available by default (FR-018).
 * `volunteerId` and the shift times are denormalized from the repository join
 * (the row itself stores only check + shift keys).
 */
export interface UnavailableShiftProps {
  churchId: ChurchId;
  availabilityCheckId: AvailabilityCheckId;
  shiftId: ShiftId;
  volunteerId: VolunteerId;
  shiftStartTime: Instant;
  shiftEndTime: Instant;
}

export interface AvailabilityInput {
  props: LooseProps<UnavailableShiftProps>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class UnavailableShift extends Entity<
  UnavailableShiftProps,
  UnavailableShiftId
> {
  constructor({ props, id, createdAt, updatedAt }: AvailabilityInput) {
    if (
      compareInstants({
        left: props.shiftStartTime as Instant,
        right: props.shiftEndTime as Instant,
      }) >= 0
    ) {
      throw new InvalidTimeRangeError();
    }
    super({
      props: props as UnavailableShiftProps,
      id: id as UnavailableShiftId,
      createdAt,
      updatedAt,
    });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get availabilityCheckId(): AvailabilityCheckId {
    return this._props.availabilityCheckId;
  }

  get shiftId(): ShiftId {
    return this._props.shiftId;
  }

  get volunteerId(): VolunteerId {
    return this._props.volunteerId;
  }

  get shiftStartTime(): Instant {
    return this._props.shiftStartTime;
  }

  get shiftEndTime(): Instant {
    return this._props.shiftEndTime;
  }
}
