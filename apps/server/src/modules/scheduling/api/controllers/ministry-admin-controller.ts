import type { IUsualSetupManager } from '../../domain/contracts/application/usual-setup-manager';
import {
  ministryDirectionResponseSchema,
  setDefaultDirectionBodySchema,
  toMinistryDirectionResponse,
} from '../dtos/usual-setup.dto';
import type { MinistryAdminControllerDependencies } from './ministry-admin-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { createChurchAdminHook } from '@/modules/core/api/auth/authority-access';
import { ministryParamsSchema } from '@/modules/core/api/dtos/id.dto';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { authErrorResponses } from '@/shared/api/dtos/error-response.dto';

/** Church-admin routes for a Ministry's Scheduling settings kept under `/admin`. */
export class MinistryAdminController implements FastifyController {
  readonly prefix = '/admin';

  private readonly usualSetupManager: IUsualSetupManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;

  constructor({
    usualSetupManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: MinistryAdminControllerDependencies) {
    this.usualSetupManager = usualSetupManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    registerActiveChurchPreValidation({
      app,
      resolver: this.activeChurchResolver,
      sessionGateway: this.sessionGateway,
    });

    app.addHook(
      'preValidation',
      createChurchAdminHook({ authorityGuard: this.authorityGuard }),
    );

    app.patch(
      '/ministries/:ministryId/default-direction',
      {
        schema: {
          params: ministryParamsSchema,
          tags: ['planning'],
          operationId: 'setMinistryDefaultDirection',
          summary: "Set a Ministry's default direction",
          description:
            "Set a Ministry's defaultDirection (all_in or all_out) for source-linked EventTimeBlocks with no UsualSetup entry at Send: all_out (the default) excludes them, all_in includes them with one whole-block Shift and no requirements. An explicit UsualSetup entry always wins, and source-less blocks are never auto-included.",
          body: setDefaultDirectionBodySchema,
          response: {
            200: ministryDirectionResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        const body = request.body;
        const set = await this.usualSetupManager.setDefaultDirection({
          churchId: request.churchId,
          ministryId,
          defaultDirection: body.defaultDirection,
        });
        return reply.send(toMinistryDirectionResponse(set));
      },
    );
  }
}
