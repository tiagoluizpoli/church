import type { BuildAccountDeletionSharesInput } from './account-deletion-shares.types';
import { CoreAccountDeletionShare } from '@/modules/core/application/core-account-deletion-share';
import { NotificationsAccountDeletionShare } from '@/modules/core/application/notifications-account-deletion-share';
import type { IAccountDeletionShare } from '@/modules/core/domain/contracts/application/account-deletion-share';
import { SchedulingAccountDeletionShare } from '@/modules/scheduling/application/scheduling-account-deletion-share';

/**
 * Every Module's share of an Account deletion, in the order it runs: each
 * Module's, then the Supporting Modules', then Core's (spec #1545, section
 * 4). A Module joins here with its own; Billing has none.
 */
export function buildAccountDeletionShares({
  accountDeletionRepository,
  cycleRepository,
  ministryParticipationRepository,
  membershipSchedulingRepository,
  schedulingAccountDeletionRepository,
}: BuildAccountDeletionSharesInput): IAccountDeletionShare[] {
  return [
    new SchedulingAccountDeletionShare({
      cycleRepository,
      participationRepository: ministryParticipationRepository,
      membershipScheduling: membershipSchedulingRepository,
      repository: schedulingAccountDeletionRepository,
    }),
    new NotificationsAccountDeletionShare({
      repository: accountDeletionRepository,
    }),
    new CoreAccountDeletionShare({ repository: accountDeletionRepository }),
  ];
}
