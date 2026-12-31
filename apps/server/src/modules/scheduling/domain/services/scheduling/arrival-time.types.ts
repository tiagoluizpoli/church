import type { Shift } from '../../entities/shift';

/** A Shift with what its arrival time needs. */
export interface ArrivalShift {
  shift: Shift;
  /** Its Ministry's Prep time, in minutes. */
  prepMinutes: number;
  /** It has the earliest start among its Ministry's Shifts of its participation and block. */
  firstInBlock: boolean;
}
