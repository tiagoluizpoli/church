import type { ChurchId, EventTimeBlockId, MinistryId } from '../../branded-ids';
import type { TransactionContext } from './transaction-context';

export interface ActuallyServesBlockInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  eventTimeBlockId: EventTimeBlockId;
  tx?: TransactionContext;
}

/** Core's answer to whether a Ministry serves an EventTimeBlock. */
export interface ActuallyServesRepository {
  /** The Ministry serves the block; already serving changes nothing. */
  add(input: ActuallyServesBlockInput): Promise<void>;
  /** The Ministry no longer serves the block. */
  remove(input: ActuallyServesBlockInput): Promise<void>;
}
