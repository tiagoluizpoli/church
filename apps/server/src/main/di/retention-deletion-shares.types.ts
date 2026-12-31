import type { Repositories } from './build-repositories.types';

export type BuildRetentionDeletionSharesInput = Pick<
  Repositories,
  'schedulingRetentionRepository' | 'outboxRepository'
>;
