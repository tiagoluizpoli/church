import { z } from 'zod';
import type { ISwapRequestManager } from '../../domain/contracts/application/swap-request-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import { createOwnPermissionHook } from '../auth/scheduling-authority-access';
import { assignmentParamsSchema } from '../dtos/scheduling-id.dto';
import {
  raiseSwapRequestBodySchema,
  swapRequestResponseSchema,
} from '../dtos/swap-request.dto';
import type { SwapRequestControllerDependencies } from './swap-request-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

export class SwapRequestController implements FastifyController {
  readonly prefix = '/volunteer';

  private readonly swapRequestManager: ISwapRequestManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    swapRequestManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: SwapRequestControllerDependencies) {
    this.swapRequestManager = swapRequestManager;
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
      createOwnPermissionHook({ authorityGuard: this.authorityGuard }),
    );

    app.post(
      '/assignments/:assignmentId/swap-requests',
      {
        config: { ownPermission: 'scheduling:own-swap-requests.change' },
        schema: {
          tags: ['volunteer'],
          operationId: 'raiseSwapRequest',
          params: assignmentParamsSchema,
          summary: 'Raise a swap request on one of the caller’s Assignments',
          description:
            'Ask the leader to change one of the current Volunteer’s own published, not-started Assignments. The Assignment is not changed. Anyone else’s is 403 to who may see that Ministry’s swap requests, and 404, as an unknown one, to everyone else.',
          body: raiseSwapRequestBodySchema,
          response: {
            201: swapRequestResponseSchema,
            ...authErrorResponses,
            400: errorResponseSchema,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { assignmentId } = request.params;
        const body = request.body;
        const raised = await this.swapRequestManager.raise({
          churchId: request.churchId,
          userId: request.userId,
          assignmentId,
          note: body.note,
        });
        return reply.status(201).send(raised);
      },
    );

    app.delete(
      '/assignments/:assignmentId/swap-requests/current',
      {
        config: { ownPermission: 'scheduling:own-swap-requests.change' },
        schema: {
          tags: ['volunteer'],
          operationId: 'withdrawSwapRequest',
          params: assignmentParamsSchema,
          summary:
            'Withdraw the open swap request on one of the caller’s Assignments',
          description:
            'Close the caller’s open swap request as withdrawn. The Assignment is not changed and nobody is notified. 409 when the request is already closed. Anyone else’s Assignment is refused as when raising one.',
          response: {
            204: z.null(),
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { assignmentId } = request.params;
        await this.swapRequestManager.withdraw({
          churchId: request.churchId,
          userId: request.userId,
          assignmentId,
        });
        return reply.status(204).send(null);
      },
    );
  }
}
