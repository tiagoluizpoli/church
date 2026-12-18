import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface MinistryCreatedInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx: TransactionContext;
}

export interface ListServingMinistriesInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  tx: TransactionContext;
}

/**
 * The served Module extension point (ADR-0022): implemented by each Module
 * that Ministries serve, injected as an array. It has only what Core calls.
 */
export interface IServedModule {
  /** In the create transaction. The Module writes its own part and decides its own default. */
  onMinistryCreated(input: MinistryCreatedInput): Promise<void>;
  /** The given Ministries that serve this Module now (not Stopping, not stopped). One query for the whole list. */
  listServingMinistries(
    input: ListServingMinistriesInput,
  ): Promise<MinistryId[]>;
}
