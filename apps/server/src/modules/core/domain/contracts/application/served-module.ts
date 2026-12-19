import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { MinistryWorkingMinutes } from '@/modules/core/domain/services/planning/running-time-block.types';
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

export interface ListWorkingMinutesInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  tx: TransactionContext;
}

/**
 * The served Module extension point (ADR-0022): implemented by each Module
 * that Ministries serve, injected as an array. It has only what Core calls.
 */
export interface IServedModule {
  /** Its name in each Church's Module state: the prefix its permissions carry. */
  readonly module: string;
  /** In the create transaction. The Module writes its own part and decides its own default. */
  onMinistryCreated(input: MinistryCreatedInput): Promise<void>;
  /** The given Ministries that serve this Module now (not Stopping, not stopped). One query for the whole list. */
  listServingMinistries(
    input: ListServingMinistriesInput,
  ): Promise<MinistryId[]>;
  /**
   * The given Ministries' Prep and Wrap-up minutes in this Module; one left out
   * has neither. Core asks only while the Module is on. One query for the whole list.
   */
  listWorkingMinutes(
    input: ListWorkingMinutesInput,
  ): Promise<MinistryWorkingMinutes[]>;
}
