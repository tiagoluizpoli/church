import type { ChurchId } from '../../branded-ids/church-id';
import type { EventTimeBlockId } from '../../branded-ids/event-time-block-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ActuallyServesBlockInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  eventTimeBlockId: EventTimeBlockId;
  tx?: TransactionContext;
}

export interface ListServingOfInput {
  ministryIds: MinistryId[];
}

export interface CopyUsuallyServesInput {
  churchId: ChurchId;
  /** Blocks without a template block, or whose block nobody answered, get nothing. */
  eventTimeBlockIds: EventTimeBlockId[];
  /** Of the locked active Ministries, those a served Module lists as serving now. */
  listServing: (input: ListServingOfInput) => Promise<MinistryId[]>;
  tx: TransactionContext;
}

/** Core's answer to whether a Ministry serves an EventTimeBlock. */
export interface ActuallyServesRepository {
  /**
   * Each active Ministry that usually serves a block's template block, and
   * that `listServing` keeps, now serves the block. Locks the active
   * Ministries against a concurrent archive or stop first, as Event creation
   * does, then asks `listServing`.
   */
  copyUsual(input: CopyUsuallyServesInput): Promise<void>;
  /** The Ministry serves the block; already serving changes nothing. */
  add(input: ActuallyServesBlockInput): Promise<void>;
  /** The Ministry no longer serves the block. */
  remove(input: ActuallyServesBlockInput): Promise<void>;
}
