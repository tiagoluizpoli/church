import type { BuildAccountDeletionSharesInput } from './account-deletion-shares.types';
import { deletedPersonName } from './deleted-person-name';
import { notificationNamedFields } from './notification-kinds';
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
  namedMessageRepository,
  cycleRepository,
  ministryParticipationRepository,
  membershipSchedulingRepository,
  schedulingAccountDeletionRepository,
  config,
  emailPreparer,
  leaderNotice,
}: BuildAccountDeletionSharesInput): IAccountDeletionShare[] {
  const { processingLeaseMs } = config.outbox;
  return [
    new SchedulingAccountDeletionShare({
      cycleRepository,
      participationRepository: ministryParticipationRepository,
      membershipScheduling: membershipSchedulingRepository,
      repository: schedulingAccountDeletionRepository,
      leaderNotice,
    }),
    new NotificationsAccountDeletionShare({
      repository: accountDeletionRepository,
      namedMessages: namedMessageRepository,
      emailPreparer,
      namedFields: notificationNamedFields,
      deletedName: deletedPersonName(config),
      processingLeaseMs,
    }),
    new CoreAccountDeletionShare({ repository: accountDeletionRepository }),
  ];
}
