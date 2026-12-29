import type { IUsualSetupManager } from '../../domain/contracts/application/usual-setup-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import {
  ministryDirectionResponseSchema,
  setDefaultDirectionBodySchema,
  toMinistryDirectionResponse,
} from '../dtos/usual-setup.dto';
import type { MinistryAdminControllerDependencies } from './ministry-admin-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import {
  assertPermission,
  assertPermissionHeld,
} from '@/modules/core/api/auth/permission-access';
import { ministryParamsSchema } from '@/modules/core/api/dtos/id.dto';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

/** Church-admin routes for a Ministry's Scheduling settings kept under `/admin`. */
export class MinistryAdminController implements FastifyController {
  readonly prefix = '/admin';

  private readonly usualSetupManager: IUsualSetupManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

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

    const authorityGuard = this.authorityGuard;
    const permission = 'scheduling:ministry-settings.change';
    // Before the input is read: a caller who could set none learns nothing of it.
    app.addHook('preValidation', (request) =>
      assertPermissionHeld({ authorityGuard, request, permission }),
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
            "Set a Ministry's defaultDirection (all_in or all_out) for source-linked EventTimeBlocks with no UsualSetup entry at Open: all_out (the default) excludes them, all_in includes them with one whole-block Shift and no requirements. An explicit UsualSetup entry always wins, and source-less blocks are never auto-included. 409 `MINISTRY_NOT_SERVING` once the Ministry stopped serving Volunteer Scheduling.",
          body: setDefaultDirectionBodySchema,
          response: {
            200: ministryDirectionResponseSchema,
            ...authErrorResponses,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        const { churchId, body } = request;
        const question = {
          permission,
          record: { churchId, ministryId },
        } as const;
        await assertPermission({ authorityGuard, request, question });
        const set = await this.usualSetupManager.setDefaultDirection({
          churchId,
          ministryId,
          defaultDirection: body.defaultDirection,
        });
        return reply.send(toMinistryDirectionResponse(set));
      },
    );
  }
}
