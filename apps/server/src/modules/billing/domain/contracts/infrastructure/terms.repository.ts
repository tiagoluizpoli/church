import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindTermsInEffectInput {
  at: Instant;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface IsTermsAcceptedInput {
  churchId: ChurchId;
  version: string;
  tx?: TransactionContext;
}

export interface SaveTermsAcceptanceInput {
  churchId: ChurchId;
  version: string;
  actorId: UserId;
  /** The change's, shared with the audit rows of the changes it came with. */
  correlationId: string;
  at: Instant;
  tx: TransactionContext;
}

/** The Terms versions, platform data, and each Church's acceptances. */
export interface TermsRepository {
  /** The latest version effective at or before `at`, or null with none. */
  findVersionInEffect(input: FindTermsInEffectInput): Promise<string | null>;
  isAccepted(input: IsTermsAcceptedInput): Promise<boolean>;
  /** Records the acceptance and audits it; one already there stays as it is. */
  saveAcceptance(input: SaveTermsAcceptanceInput): Promise<void>;
}
