import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../branded-ids/church-id';
import type { UserId } from '../branded-ids/user-id';

/**
 * `by_owner`: the Owner cancelled it. `receiver_left`: the receiver is no
 * longer a Church Member. `owner_changed`: the person who asked is no longer
 * the Owner.
 */
export const OWNERSHIP_TRANSFER_CANCEL_REASON_OPTIONS = [
  'by_owner',
  'receiver_left',
  'owner_changed',
] as const;

export type OwnershipTransferCancelReason =
  (typeof OWNERSHIP_TRANSFER_CANCEL_REASON_OPTIONS)[number];

/** The Owner's request to hand the Church to another Church Member. */
export interface OwnershipTransfer {
  id: string;
  churchId: ChurchId;
  /** The Owner who asked. */
  requestedById: UserId;
  receiverId: UserId;
  /** Fixed at its start. */
  effectiveAt: Instant;
  /** Neither completed nor cancelled. */
  isPending: boolean;
}

/** What a person's page says of an Ownership Transfer. */
export interface PersonOwnershipTransfer {
  /** On the Owner's and the receiver's page alone; null anywhere else, or with none pending. */
  pending: {
    id: string;
    receiver: { memberId: string; name: string };
    effectiveAt: Instant;
    canCancel: boolean;
  } | null;
  /** For the Owner, on anybody else's page: hand the Church to this person. */
  start: {
    /** False while one is pending, whoever receives it. */
    canStart: boolean;
    /** The wait a transfer started now would have. */
    waitHours: number;
  } | null;
}
