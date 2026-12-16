import type { FastifyController } from '@/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/api/contracts/fastify-typed-instance.types';
import { ChurchInvitationRedemptionController } from '@/api/controllers/church-invitation-redemption-controller';
import type { ChurchInvitationRedemptionControllerDependencies } from '@/api/controllers/church-invitation-redemption-controller.types';
import { MinistryInvitationRedemptionController } from '@/api/controllers/ministry-invitation-redemption-controller';
import type { MinistryInvitationRedemptionControllerDependencies } from '@/api/controllers/ministry-invitation-redemption-controller.types';
import { RedemptionDebugController } from '@/api/controllers/redemption-debug-controller';
import type { RedemptionDebugControllerDependencies } from '@/api/controllers/redemption-debug-controller.types';
import { VolunteerTransferController } from '@/api/controllers/volunteer-transfer-controller';
import type { VolunteerTransferControllerDependencies } from '@/api/controllers/volunteer-transfer-controller.types';

type RedemptionControllersDependencies =
  ChurchInvitationRedemptionControllerDependencies &
    MinistryInvitationRedemptionControllerDependencies &
    VolunteerTransferControllerDependencies &
    RedemptionDebugControllerDependencies;

/**
 * Every `/redemption` resource controller as one registrable unit, so an HTTP
 * test mounts the whole redemption surface the way production does.
 */
export class RedemptionControllers implements FastifyController {
  readonly prefix = '/redemption';

  private readonly controllers: FastifyController[];

  constructor(dependencies: RedemptionControllersDependencies) {
    this.controllers = [
      new ChurchInvitationRedemptionController(dependencies),
      new MinistryInvitationRedemptionController(dependencies),
      new VolunteerTransferController(dependencies),
      new RedemptionDebugController(dependencies),
    ];
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(app: FastifyTypedInstance, _opts: Record<string, unknown>) {
    for (const controller of this.controllers) {
      app.register(controller.registerRoutes.bind(controller));
    }
  }
}
