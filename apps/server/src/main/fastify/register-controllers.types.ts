import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';

export interface RegisterControllersParams {
  app: FastifyTypedInstance;
  controllers: FastifyController[];
}
