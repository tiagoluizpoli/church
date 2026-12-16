import type { FastifyController } from '@/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/api/contracts/fastify-typed-instance.types';
import { PrepareAvailabilityController } from '@/api/controllers/prepare-availability-controller';
import type { PrepareAvailabilityControllerDependencies } from '@/api/controllers/prepare-availability-controller.types';
import { PrepareParticipationController } from '@/api/controllers/prepare-participation-controller';
import type { PrepareParticipationControllerDependencies } from '@/api/controllers/prepare-participation-controller.types';
import { PrepareScheduleController } from '@/api/controllers/prepare-schedule-controller';
import type { PrepareScheduleControllerDependencies } from '@/api/controllers/prepare-schedule-controller.types';

type PrepareControllersDependencies = PrepareScheduleControllerDependencies &
  PrepareParticipationControllerDependencies &
  PrepareAvailabilityControllerDependencies;

/**
 * Every `/prepare` resource controller as one registrable unit, so an HTTP
 * test mounts the whole Prepare surface the way production does.
 */
export class PrepareControllers implements FastifyController {
  readonly prefix = '/prepare';

  private readonly controllers: FastifyController[];

  constructor(dependencies: PrepareControllersDependencies) {
    this.controllers = [
      new PrepareScheduleController(dependencies),
      new PrepareParticipationController(dependencies),
      new PrepareAvailabilityController(dependencies),
    ];
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(app: FastifyTypedInstance, _opts: Record<string, unknown>) {
    for (const controller of this.controllers) {
      app.register(controller.registerRoutes.bind(controller));
    }
  }
}
