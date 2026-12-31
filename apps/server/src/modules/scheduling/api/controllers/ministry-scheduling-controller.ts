import type {
  IMinistrySchedulingManager,
  MinistrySchedulingView,
} from '../../domain/contracts/application/ministry-scheduling-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import {
  ministrySchedulingBodySchema,
  ministrySchedulingResponseSchema,
} from '../dtos/ministry-scheduling.dto';
import type {
  AnswerForInput,
  MinistrySchedulingControllerDependencies,
} from './ministry-scheduling-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import {
  assertPermission,
  resolvePermittedMinistry,
} from '@/modules/core/api/auth/permission-access';
import { ministryParamsSchema } from '@/modules/core/api/dtos/id.dto';
import { requestCaller } from '@/modules/core/api/utils/request-caller';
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

/** Scheduling's part of a Ministry: whether it serves, and its Prep and Wrap-up time. */
export class MinistrySchedulingController implements FastifyController {
  readonly prefix = '/ministries/:ministryId/scheduling';

  private readonly ministryManager: IMinistryManager;
  private readonly ministrySchedulingManager: IMinistrySchedulingManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    ministryManager,
    ministrySchedulingManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: MinistrySchedulingControllerDependencies) {
    this.ministryManager = ministryManager;
    this.ministrySchedulingManager = ministrySchedulingManager;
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
          operationId: 'getMinistryScheduling',
          params: ministryParamsSchema,
          summary: "Read a Ministry's Volunteer Scheduling part",
          description:
            'Whether the Ministry serves Volunteer Scheduling (serving, stopping while its work under way finishes, or stopped), whether switching it off now would wait for work under way (and, for a caller who may switch it, until when and for which Cycles), and its Prep and Wrap-up minutes.',
          response: {
            200: ministrySchedulingResponseSchema,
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
        const { churchId } = request;
        const view = await this.ministrySchedulingManager.getMinistryScheduling(
          { churchId, ministryId },
        );
        const answer = await this.answerFor({ view, request, ministryId });
        return reply.send(answer);
      },
    );

    app.patch(
      '/',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'updateMinistryScheduling',
          params: ministryParamsSchema,
          summary: "Change a Ministry's Volunteer Scheduling part",
          description:
            'serving false asks for a stop unless one was asked already: with work under way the Ministry is stopping until it ends, otherwise stopped at once. serving true clears the stop, which cancels a stopping one and serves a stopped one again. Prep and Wrap-up are whole minutes from 0 to 240. A leader of the Ministry may change the minutes only: with serving, alone or beside them, the whole request is refused. Minutes without serving true are 409 `MINISTRY_NOT_SERVING` for a stopped Ministry. Answers as the read.',
          body: ministrySchedulingBodySchema,
          response: {
            200: ministrySchedulingResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const ministryId = await resolvePermittedMinistry({
          authorityGuard: this.authorityGuard,
          permission: 'scheduling:ministry-minutes.change',
          ministryManager: this.ministryManager,
          request,
          ministryId: request.params.ministryId,
        });
        const { churchId, body } = request;
        if (body.serving !== undefined) {
          await assertPermission({
            authorityGuard: this.authorityGuard,
            request,
            question: {
              permission: 'scheduling:ministry-settings.change',
              record: { churchId, ministryId },
            },
          });
        }
        const view =
          await this.ministrySchedulingManager.updateMinistryScheduling({
            churchId,
            ministryId,
            ...body,
          });
        const answer = await this.answerFor({ view, request, ministryId });
        return reply.send(answer);
      },
    );
  }

  /** What a stop would wait for is only for who may ask for one. */
  private async answerFor({
    view,
    request,
    ministryId,
  }: AnswerForInput): Promise<MinistrySchedulingView> {
    if (!view.stopWouldEndAfter) return view;
    const { allowed: maySwitch } = await this.authorityGuard.decidePermission({
      ...requestCaller({ request }),
      question: {
        permission: 'scheduling:ministry-settings.change',
        record: { churchId: request.churchId, ministryId },
      },
    });
    return maySwitch ? view : { ...view, stopWouldEndAfter: null };
  }
}
