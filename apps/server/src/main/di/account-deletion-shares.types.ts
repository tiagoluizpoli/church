import type { Repositories } from './build-repositories.types';

export type BuildAccountDeletionSharesInput = Pick<
  Repositories,
  | 'accountDeletionRepository'
  | 'cycleRepository'
  | 'ministryParticipationRepository'
  | 'membershipSchedulingRepository'
  | 'schedulingAccountDeletionRepository'
>;
