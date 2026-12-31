import type { ChurchAccessLevel } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface LockChurchAccessInput {
  churchId: ChurchId;
  /**
   * The longest this transaction waits for any lock, this one and those after
   * it; past it the statement fails. Left out, it waits as long as it takes.
   */
  maxWaitMs?: number;
  tx: TransactionContext;
}

export type KeepChurchInput = Pick<LockChurchAccessInput, 'churchId' | 'tx'>;

export interface FindChurchAccessTargetInput {
  churchId: ChurchId;
  /** Church Membership id: opaque, not a User or Volunteer id. */
  memberId: string;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** A Church Membership's current Church access and the User holding it. */
export interface ChurchAccessTarget {
  memberId: string;
  userId: UserId;
  accessLevel: ChurchAccessLevel;
  /** The Church's Owner, who reads as `admin`. */
  isOwner: boolean;
  /** Every Church-wide Access Role they hold, of any Module. */
  churchRoles: readonly string[];
}

export interface SaveAccessRoleChangeInput {
  churchId: ChurchId;
  actorId: UserId;
  target: ChurchAccessTarget;
  role: string;
  /** Given, or taken away. */
  granted: boolean;
  correlationId: string;
  changedAt: Date;
  tx: TransactionContext;
}

/**
 * Church access is an Admin or Owner grant. Every method runs inside the
 * caller's transaction, after `lockChurch`; `keepChurch` stands alone.
 */
export interface ChurchAccessRepository {
  /** Serializes every Church access change of one Church until the transaction ends. */
  lockChurch(input: LockChurchAccessInput): Promise<void>;
  /**
   * Keeps the Church from being deleted until the transaction ends, and waits
   * for nothing but its deletion: no `lockChurch` holds it up. For a
   * transaction that writes rows of the Church but changes no access.
   */
  keepChurch(input: KeepChurchInput): Promise<void>;
  /** The Church's Church Membership, or undefined when missing or in another Church. */
  findTarget(
    input: FindChurchAccessTargetInput,
  ): Promise<ChurchAccessTarget | undefined>;
  /**
   * Gives or takes one Church-wide Access Role and writes its one
   * `access_role_granted` or `access_role_revoked` audit row.
   */
  saveRoleChange(input: SaveAccessRoleChangeInput): Promise<void>;
}
