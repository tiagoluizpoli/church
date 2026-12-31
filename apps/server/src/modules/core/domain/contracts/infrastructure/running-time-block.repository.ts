import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { ServedTimeBlock } from '../../services/planning/running-time-block.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListChurchMinistryIdsInput {
  churchId: ChurchId;
  tx?: TransactionContext;
}

export interface ListTimeBlocksAroundInput {
  churchId: ChurchId;
  /** Blocks that started at this time or before it. */
  startedBy: Instant;
  /** And that ended after this one. */
  endedAfter: Instant;
  tx?: TransactionContext;
}

export interface RunningTimeBlockRepository {
  /** Every Ministry of the Church, archived ones included, by id. */
  listMinistryIds(input: ListChurchMinistryIdsInput): Promise<MinistryId[]>;
  /**
   * The Church's blocks with who serves them. Only a cancelled block, or one of
   * a cancelled Event, is left out: hidden ones and those of a Draft Cycle count.
   */
  listAround(input: ListTimeBlocksAroundInput): Promise<ServedTimeBlock[]>;
}
