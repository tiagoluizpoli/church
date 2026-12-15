import type {
  ChurchId,
  MinistryId,
  TemplateTimeBlockId,
} from '../../branded-ids';
import type { TransactionContext } from './transaction-context';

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
