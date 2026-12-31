import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  OwnershipTransfer,
  OwnershipTransferCancelReason,
} from '../../entities/ownership-transfer';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindOwnershipTransferInput {
  churchId: ChurchId;
  transferId: string;
  tx: TransactionContext;
}

export interface FindPendingOwnershipTransferInput {
  churchId: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface FindDueOwnershipTransfersInput {
  /** Due at this moment or before it. */
  dueAt: Instant;
  limit: number;
  /** The last one of the batch before; omitted for the first batch. */
  afterId?: string;
}

/** Enough to take its Church's lock and read it again. */
export type DueOwnershipTransfer = Pick<OwnershipTransfer, 'id' | 'churchId'>;

export interface FindOwnershipTransferPartiesInput {
  transfer: OwnershipTransfer;
  tx: TransactionContext;
}

/** Where the two people of a transfer stand now. */
export interface OwnershipTransferParties {
  requesterIsOwner: boolean;
  receiverIsMember: boolean;
  receiverIsAdmin: boolean;
}

export interface FindReassignmentPeopleInput {
  churchId: ChurchId;
  /** The new Owner's address, in any case. */
  email: string;
  tx: TransactionContext;
}

/** A Church Member as the Platform Operator's command names them. */
export interface ReassignmentPerson {
  userId: UserId;
  name: string;
  email: string;
  isOwner: boolean;
  isAdmin: boolean;
}

export interface ReassignmentPeople {
  /** Undefined while the Church's first ChurchAdmin was not admitted. */
  owner: ReassignmentPerson | undefined;
  /** Undefined when nobody with that address is a Church Member. */
  receiver: ReassignmentPerson | undefined;
}

export interface FindOwnershipTransferReceiverInput {
  churchId: ChurchId;
  receiverId: UserId;
}

/** The receiver as their page names them. */
export interface OwnershipTransferReceiver {
  memberId: string;
  name: string;
}

export interface FindOwnershipTransferNoticeInput {
  churchId: ChurchId;
  transferId: string;
}

/** A transfer as its Notifications and emails tell it, read at delivery. */
export interface OwnershipTransferNotice {
  /** Each null once that person deleted their account (spec #1545). */
  requestedById: UserId | null;
  requesterName: string | null;
  receiverName: string | null;
  /** Null once the receiver is no longer a Church Member. */
  receiverMemberId: string | null;
  effectiveAt: Instant;
  /** Null unless it was cancelled. */
  cancelReason: OwnershipTransferCancelReason | null;
}

export interface SaveOwnershipTransferStartInput {
  churchId: ChurchId;
  requestedById: UserId;
  receiverId: UserId;
  /** The Owner, or the Platform Operator who reassigns the Church, for the audit. */
  actorId: UserId;
  requestedAt: Instant;
  effectiveAt: Instant;
  tx: TransactionContext;
}

export interface SaveOwnershipTransferCompletionInput {
  transfer: OwnershipTransfer;
  /** The Admin grant the receiver loses, for the audit. */
  receiverIsAdmin: boolean;
  /** Who asked: the Owner, or the Platform Operator who reassigns the Church. */
  actorId: UserId;
  completedAt: Instant;
  tx: TransactionContext;
}

export interface SaveOwnershipTransferCancellationInput {
  transfer: OwnershipTransfer;
  /** The Owner who cancels it, or who asked for it when nobody does. */
  actorId: UserId;
  reason: OwnershipTransferCancelReason;
  cancelledAt: Instant;
  tx: TransactionContext;
}

/**
 * Ownership Transfers. Every method that takes a required `tx` runs after
 * `ChurchAccessRepository.lockChurch` in it, and each save writes its one audit
 * row, whose actor is the Owner who asked, or who cancelled it, or the
 * Platform Operator who reassigned the Church (#2015).
 */
export interface OwnershipTransferRepository {
  findById(
    input: FindOwnershipTransferInput,
  ): Promise<OwnershipTransfer | undefined>;
  /** The Church's one pending transfer. */
  findPending(
    input: FindPendingOwnershipTransferInput,
  ): Promise<OwnershipTransfer | undefined>;
  /** The receiver's Church Membership and name; undefined once they left. */
  findReceiver(
    input: FindOwnershipTransferReceiverInput,
  ): Promise<OwnershipTransferReceiver | undefined>;
  /** Undefined for an unknown one, or one of another Church. */
  findNotice(
    input: FindOwnershipTransferNoticeInput,
  ): Promise<OwnershipTransferNotice | undefined>;
  /** Pending ones of every Church, longest due first. */
  findDue(
    input: FindDueOwnershipTransfersInput,
  ): Promise<DueOwnershipTransfer[]>;
  findParties(
    input: FindOwnershipTransferPartiesInput,
  ): Promise<OwnershipTransferParties>;
  /** The Church's Owner and the Church Member with this address. */
  findReassignmentPeople(
    input: FindReassignmentPeopleInput,
  ): Promise<ReassignmentPeople>;
  saveStart(input: SaveOwnershipTransferStartInput): Promise<OwnershipTransfer>;
  /** Moves the Owner role and marks the transfer completed. */
  saveCompletion(input: SaveOwnershipTransferCompletionInput): Promise<void>;
  saveCancellation(
    input: SaveOwnershipTransferCancellationInput,
  ): Promise<void>;
}
