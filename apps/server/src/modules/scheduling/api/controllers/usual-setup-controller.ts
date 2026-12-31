import type { IUsualSetupManager } from '../../domain/contracts/application/usual-setup-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import {
  usualSetupBlockListResponseSchema,
  usualSetupBlockParamsSchema,
  usualSetupBlockResponseSchema,
  usualSetupEntryBodySchema,
  usualSetupMapper,
} from '../dtos/usual-setup.dto';
import type { UsualSetupControllerDependencies } from './usual-setup-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { resolvePermittedMinistry } from '@/modules/core/api/auth/permission-access';
import { ministryParamsSchema } from '@/modules/core/api/dtos/id.dto';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { IMinistryManager } from '@/modules/core/domain/contracts/application/ministry-manager';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

/** A Ministry's Usual setup, for ChurchAdmins and the Ministry's own leaders. */
export class UsualSetupController implements FastifyController {
  readonly prefix = '/ministries/:ministryId/usual-setup';

  private readonly ministryManager: IMinistryManager;
  private readonly usualSetupManager: IUsualSetupManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    ministryManager,
    usualSetupManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: UsualSetupControllerDependencies) {
    this.ministryManager = ministryManager;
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

    app.get(
      '/',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'listUsualSetup',
          params: ministryParamsSchema,
          summary: "List a Ministry's Usual setup",
          description:
            "Every current TemplateTimeBlock, by template name and block order, with the managed Ministry's saved UsualSetup entry when it has one.",
          response: {
            200: usualSetupBlockListResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const ministryId = await resolvePermittedMinistry({
          authorityGuard: this.authorityGuard,
          permission: 'scheduling:usual-setup.view',
          ministryManager: this.ministryManager,
          request,
          ministryId: request.params.ministryId,
        });
        const blocks = await this.usualSetupManager.listUsualSetupBlocks({
          churchId: request.churchId,
          ministryId,
        });
        return reply.send(usualSetupMapper.toBlockListResponse(blocks));
      },
    );

    app.put(
      '/:sourceTemplateTimeBlockId',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'saveUsualSetupBlock',
          params: usualSetupBlockParamsSchema,
          summary: "Save one block's Usual setup",
          description:
            "Insert or replace the managed Ministry's UsualSetup entry for one TemplateTimeBlock: whether it serves, its Shift split and per-Shift headcounts. Other blocks' entries are untouched. 409 `MINISTRY_NOT_SERVING` once the Ministry stopped serving Volunteer Scheduling; a stopping one still saves.",
          body: usualSetupEntryBodySchema,
          response: {
            200: usualSetupBlockResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const ministryId = await resolvePermittedMinistry({
          authorityGuard: this.authorityGuard,
          permission: 'scheduling:usual-setup.change',
          ministryManager: this.ministryManager,
          request,
          ministryId: request.params.ministryId,
        });
        const { sourceTemplateTimeBlockId } = request.params;
        const block = await this.usualSetupManager.saveUsualSetupBlock({
          churchId: request.churchId,
          ministryId,
          entry: usualSetupMapper.toEntryInput({
            sourceTemplateTimeBlockId,
            body: request.body,
          }),
        });
        return reply.send(usualSetupMapper.toBlockResponse(block));
      },
    );
  }
}
