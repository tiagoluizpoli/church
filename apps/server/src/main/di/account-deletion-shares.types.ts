import type { Repositories } from './build-repositories.types';
import type { CompositionRootDependencies } from './dependencies.types';
import type { IAccountDeletionLeaderNotice } from '@/modules/core/domain/contracts/application/account-deletion-leader-notice';
import type { EmailPreparer } from '@/modules/core/domain/contracts/infrastructure/email-sender';

export type BuildAccountDeletionSharesInput = Pick<
  Repositories,
  | 'accountDeletionRepository'
  | 'namedMessageRepository'
  | 'cycleRepository'
  | 'ministryParticipationRepository'
  | 'membershipSchedulingRepository'
  | 'schedulingAccountDeletionRepository'
> & {
  config: CompositionRootDependencies['config'];
  emailPreparer: EmailPreparer;
  leaderNotice: IAccountDeletionLeaderNotice;
};
