import type { IOutboxDrainer } from '@lunalabs/notifications';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';

export interface CreateOutboxPollerInput {
  app: FastifyTypedInstance;
  drainer: IOutboxDrainer;
  intervalMs: number;
  batchSize: number;
}
