import type { FastifyTypedInstance } from '../../api/contracts/fastify-typed-instance.types';
import type { FastifyController } from '@/api/contracts/fastify-controller';

export interface RegisterControllersParams {
  app: FastifyTypedInstance;
  controllers: FastifyController[];
}
