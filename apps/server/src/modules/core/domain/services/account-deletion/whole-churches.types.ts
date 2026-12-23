import type { ChurchId } from '../../branded-ids/church-id';
import type { AccountDeletionRefusal } from '@/modules/core/domain/contracts/application/account-deletion-share';

export interface DecideWholeChurchesInput {
  /** Every share's refusals, read under the deletion's locks. */
  refusals: AccountDeletionRefusal[];
  /** The Churches the Platform Operator confirmed for deletion whole. */
  confirmedChurchIds: ChurchId[];
}

export interface WholeChurchesDecision {
  /** What still stops the deletion. */
  refusals: AccountDeletionRefusal[];
  /** The Churches deleted whole with the account, in the refusals' order. */
  deletedChurchIds: ChurchId[];
}

export interface SoleMemberChurchIdsInput {
  refusals: AccountDeletionRefusal[];
}
