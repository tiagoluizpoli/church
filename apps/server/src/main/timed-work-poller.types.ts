import type { TimedWorkWiring } from './di/composition-root.types';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';

export interface CreateTimedWorkPollerInput {
  app: FastifyTypedInstance;
  timedWork: TimedWorkWiring;
}
