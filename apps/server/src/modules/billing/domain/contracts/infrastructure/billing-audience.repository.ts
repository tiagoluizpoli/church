import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListBillingContactsInput {
  churchId: ChurchId;
  tx: TransactionContext;
}

/** Who is told about a Church's billing (#1495): its Owner and everyone holding Finance. */
export interface BillingAudienceRepository {
  /** Their User ids, each once. */
  listBillingContacts(input: ListBillingContactsInput): Promise<UserId[]>;
}
