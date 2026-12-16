import { PrepareAvailabilityController } from '@/modules/scheduling/api/controllers/prepare-availability-controller';
import type { PrepareAvailabilityControllerDependencies } from '@/modules/scheduling/api/controllers/prepare-availability-controller.types';
import { PrepareParticipationController } from '@/modules/scheduling/api/controllers/prepare-participation-controller';
import type { PrepareParticipationControllerDependencies } from '@/modules/scheduling/api/controllers/prepare-participation-controller.types';
import { PrepareScheduleController } from '@/modules/scheduling/api/controllers/prepare-schedule-controller';
import type { PrepareScheduleControllerDependencies } from '@/modules/scheduling/api/controllers/prepare-schedule-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';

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
