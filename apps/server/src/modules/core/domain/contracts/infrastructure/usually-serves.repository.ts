import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { TemplateTimeBlockId } from '../../branded-ids/template-time-block-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface SetUsuallyServesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  templateTimeBlockId: TemplateTimeBlockId;
  serves: boolean;
  tx?: TransactionContext;
}

/**
 * Core's answer to whether a Ministry usually serves a TemplateTimeBlock. A
 * block with no answer was never set up, which differs from "no".
 */
export interface UsuallyServesRepository {
  /** Saves this one block's answer; other blocks stay untouched. */
  set(input: SetUsuallyServesInput): Promise<void>;
}
