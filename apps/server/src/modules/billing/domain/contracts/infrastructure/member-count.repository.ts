import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface CountMembersInput {
  churchId: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** A Church's member count, the Member Range's measure. */
export interface MemberCountRepository {
  /** Every `member` row of the Church, the Owner and Admins included, now. */
  countLive(input: CountMembersInput): Promise<number>;
}
