import { ChurchInvitationRedemptionController } from '@/modules/core/api/controllers/church-invitation-redemption-controller';
import type { ChurchInvitationRedemptionControllerDependencies } from '@/modules/core/api/controllers/church-invitation-redemption-controller.types';
import { MinistryInvitationRedemptionController } from '@/modules/core/api/controllers/ministry-invitation-redemption-controller';
import type { MinistryInvitationRedemptionControllerDependencies } from '@/modules/core/api/controllers/ministry-invitation-redemption-controller.types';
import { RedemptionDebugController } from '@/modules/core/api/controllers/redemption-debug-controller';
import type { RedemptionDebugControllerDependencies } from '@/modules/core/api/controllers/redemption-debug-controller.types';
import { VolunteerTransferController } from '@/modules/core/api/controllers/volunteer-transfer-controller';
import type { VolunteerTransferControllerDependencies } from '@/modules/core/api/controllers/volunteer-transfer-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';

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
