import type { FastifyController } from '@/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/api/contracts/fastify-typed-instance.types';
import { AssignCycleController } from '@/api/controllers/assign-cycle-controller';
import type { AssignCycleControllerDependencies } from '@/api/controllers/assign-cycle-controller.types';
import { AssignStaffingController } from '@/api/controllers/assign-staffing-controller';
import type { AssignStaffingControllerDependencies } from '@/api/controllers/assign-staffing-controller.types';

type AssignControllersDependencies = AssignCycleControllerDependencies &
  AssignStaffingControllerDependencies;

/**
 * Every `/assign` resource controller as one registrable unit, so an HTTP test
 * mounts the whole Assign surface the way production does.
 */
export class AssignControllers implements FastifyController {
  readonly prefix = '/assign';

  private readonly controllers: FastifyController[];

  constructor(dependencies: AssignControllersDependencies) {
    this.controllers = [
      new AssignCycleController(dependencies),
      new AssignStaffingController(dependencies),
    ];
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(app: FastifyTypedInstance, _opts: Record<string, unknown>) {
    for (const controller of this.controllers) {
      app.register(controller.registerRoutes.bind(controller));
    }
  }
}
