import type {
  AuthorityActor,
  MinistryMembershipFact,
} from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ResolveAuthorityActorInput {
  userId: UserId;
  activeChurchId: ChurchId;
  tx?: TransactionContext;
}

/**
 * Builds the `AuthorityActor` AuthorityService evaluates against, resolving
 * verified User, Church Membership and Active Church from the authentication
 * adapter, and Ministry Membership, Team Membership, Role and ownership from
 * the domain repositories.
 */
export interface AuthorityActorRepository {
  resolveActor(input: ResolveAuthorityActorInput): Promise<AuthorityActor>;
}

export interface MembershipFacts {
  ministryMemberships: MinistryMembershipFact[];
}
