import type { Instant } from '@lunalabs/time';
import type { Shift } from '../../entities/shift';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';

/** A Shift with what its Ministry's Wrap-up window needs. */
export interface WrapUpShift {
  shift: Shift;
  ministryId: MinistryId;
  ministryName: string;
  /** The Ministry's Wrap-up time, in minutes. */
  wrapUpMinutes: number;
  /** It has the latest end among its Ministry's Shifts of its participation and block. */
  lastInBlock: boolean;
}

export interface FindWrapUpWindowsInput {
  /** The Shift being filled. */
  target: WrapUpShift;
  /** The Shifts of the Volunteer's other active Assignments. */
  bookings: readonly WrapUpShift[];
}

/** A Wrap-up window one side of the assign starts inside. */
export interface WrapUpWindow {
  ministryName: string;
  /** End of the Ministry's last Shift in the block, plus its Wrap-up time. */
  until: Instant;
}

export interface StartsInWindowInput {
  owner: WrapUpShift;
  other: WrapUpShift;
}
