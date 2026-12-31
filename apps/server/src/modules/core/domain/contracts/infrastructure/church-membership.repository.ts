import type { ChurchAccessLevel } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ChurchMembershipSummary {
  churchId: ChurchId;
  accessLevel: ChurchAccessLevel;
}

/** One row of the Active Church selector's compare-access listing (spec.md §1.5). */
export interface ChurchMembershipComparison extends ChurchMembershipSummary {
  /** Whether this User is the Church's Owner. */
  isOwner: boolean;
  churchName: string;
  timezone: string;
  logoKey: string | null;
  accentColor: string | null;
  lastOpenedAt: Date | null;
  /** The Church's Main Address, public or not; null without one. */
  mainAddress: { bairro: string; city: string; uf: string } | null;
}

export interface ListChurchMembershipsByUserIdInput {
  userId: UserId;
  tx?: TransactionContext;
}

export interface TouchChurchMembershipOpenedInput {
  userId: UserId;
  churchId: ChurchId;
  tx?: TransactionContext;
}

/**
 * Lists every Church Membership a User holds, independent of any active
 * Church. Used to decide between auto-selection and the selector when the
 * session carries no active organization — `AuthorityActorRepository.resolveActor`
 * is the source of truth once an active Church is known.
 */
export interface ChurchMembershipRepository {
  listByUserId(
    input: ListChurchMembershipsByUserIdInput,
  ): Promise<ChurchMembershipSummary[]>;
  /** Every Church Membership a User holds, with the identity/comparison facts the selector needs. */
  listComparisonsByUserId(
    input: ListChurchMembershipsByUserIdInput,
  ): Promise<ChurchMembershipComparison[]>;
  /** Records that a Church was just entered — called on every successful Active Church resolution that changes context (auto-select or explicit selection), never on every scoped request. */
  touchOpened(input: TouchChurchMembershipOpenedInput): Promise<void>;
}
