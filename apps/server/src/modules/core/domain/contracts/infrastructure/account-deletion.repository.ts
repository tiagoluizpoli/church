import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface AccountDeletionUserInput {
  userId: UserId;
  /** Absent: read outside a transaction, as the screen does. */
  tx?: TransactionContext;
}

export interface AccountDeletionUserTxInput {
  userId: UserId;
  tx: TransactionContext;
}

export interface AccountDeletionChurchesInput {
  /** Their own grants go with them, so they count for nothing here. */
  userId: UserId;
  churchIds: ChurchId[];
  tx: TransactionContext;
}

export interface DeleteWholeChurchInput {
  churchId: ChurchId;
  tx: TransactionContext;
}

export interface AccountDeletionChurchNamesInput {
  churchIds: ChurchId[];
  tx?: TransactionContext;
}

/** A Church as a refusal or the screen names it. */
export interface AccountDeletionChurchName {
  churchId: ChurchId;
  name: string;
  /** Its IANA time zone: the screen shows each withdrawn Shift in it. */
  timezone: string;
}

export interface AccountDeletionMinistryPartsInput {
  userId: UserId;
  churchIds: ChurchId[];
}

export interface EraseCoreShareInput {
  userId: UserId;
  /** The deletion's write time: an invitation it cancels is cancelled then. */
  at: Date;
  tx: TransactionContext;
}

/** The account as the final email and the log names need it. */
export interface DeletedAccount {
  name: string;
  email: string;
}

/** A Church the person owns; only the operator command may delete one they are alone in (W8). */
export interface OwnedChurch {
  churchId: ChurchId;
  onlyMember: boolean;
}

/** Core's part of the screen in one Church. */
export interface AccountDeletionMinistryPart {
  churchId: ChurchId;
  endedMinistries: string[];
  leaderlessMinistries: string[];
}

/** Core's and the Supporting Modules' reads and writes for an Account deletion. */
export interface AccountDeletionRepository {
  /**
   * The Churches where the person is a member, has a Volunteer profile (a
   * retired one too) or has a pending invitation, in ID order.
   */
  listChurches(input: AccountDeletionUserInput): Promise<ChurchId[]>;
  /**
   * `listChurches` and the Churches where a pending invitation they sent
   * waits, in ID order. The extra ones are only locked, so that a resend there
   * can't name them after the clean-up; the person has no other tie to them.
   */
  listChurchesToLock(input: AccountDeletionUserTxInput): Promise<ChurchId[]>;
  /** The names of these Churches, in ID order. */
  listChurchNames(
    input: AccountDeletionChurchNamesInput,
  ): Promise<AccountDeletionChurchName[]>;
  findAccount(
    input: AccountDeletionUserInput,
  ): Promise<DeletedAccount | undefined>;
  /** Locks the User row so that nothing new points at it; false when it is gone. */
  lockUser(input: AccountDeletionUserTxInput): Promise<boolean>;
  /** The Churches they own, in ID order. */
  listOwnedChurches(input: AccountDeletionUserInput): Promise<OwnedChurch[]>;
  isPlatformOperator(input: AccountDeletionUserInput): Promise<boolean>;
  listMinistryParts(
    input: AccountDeletionMinistryPartsInput,
  ): Promise<AccountDeletionMinistryPart[]>;
  /**
   * Core's share, by its marks: invitations sent to them are cancelled and
   * lose their address, the ones they sent and the Ownership Transfers lose
   * the link, the logs keep the name, password-reset rows and stored
   * redemption results go. The rest goes with the User row.
   */
  eraseCoreShare(input: EraseCoreShareInput): Promise<void>;
  /**
   * The Supporting Modules' share: their Notifications and the queued or
   * stored messages addressed to them, invitation emails to their address
   * included. Runs before Core's, which erases that address.
   */
  eraseSupportingShare(input: AccountDeletionUserTxInput): Promise<void>;
  /** Of these Churches, the ones left with an Admin and no Owner, in ID order. */
  listChurchesWithoutOwner(
    input: AccountDeletionChurchesInput,
  ): Promise<ChurchId[]>;
  /**
   * W8: the Church whose only member goes, deleted whole as the database
   * deletes a Church: its row and everything that belongs to it, former
   * members' retired profiles and past service included. After every
   * share's `deleteChurch`, which takes what the cascade cannot.
   */
  deleteChurch(input: DeleteWholeChurchInput): Promise<void>;
  /** The last step: what still cascades goes with it, what refuses fails the deletion. */
  deleteUser(input: AccountDeletionUserTxInput): Promise<void>;
}
