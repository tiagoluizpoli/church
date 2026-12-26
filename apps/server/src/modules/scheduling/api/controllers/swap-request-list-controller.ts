import { z } from 'zod';
import type { ISwapRequestListManager } from '../../domain/contracts/application/swap-request-list-manager';
import type {
  ISwapRequestManager,
  UnmarkSwapRequestCommand,
} from '../../domain/contracts/application/swap-request-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import { swapRequestIdSchema } from '../dtos/scheduling-id.dto';
import {
  coverSwapRequestBodySchema,
  coverSwapRequestConflictSchema,
  keepSwapRequestBodySchema,
  leaderSwapRequestReadSchema,
  leaderSwapRequestsQuerySchema,
  leaderSwapRequestsResponseSchema,
  markSwapRequestBodySchema,
  undoSwapRequestBodySchema,
} from '../dtos/swap-request.dto';
import type {
  MarkRouteDocs,
  MarkTargetInput,
  SwapRequestListControllerDependencies,
} from './swap-request-list-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertPermittedMinistry } from '@/modules/core/api/auth/permission-access';
import { ministryIdSchema } from '@/modules/core/api/dtos/id.dto';
import { undoWindowResponseSchema } from '@/modules/core/api/dtos/undo-window.dto';
import { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

/** The leader-facing Swap request read (Spec 28 consumes it). */
export class SwapRequestListController implements FastifyController {
  readonly prefix = '/ministries';

  private readonly swapRequestListManager: ISwapRequestListManager;
  private readonly swapRequestManager: ISwapRequestManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    swapRequestListManager,
    swapRequestManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: SwapRequestListControllerDependencies) {
    this.swapRequestListManager = swapRequestListManager;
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

    app.get(
      '/:ministryId/swap-requests',
      {
        schema: {
          tags: ['swap-requests'],
          operationId: 'listMinistrySwapRequests',
          summary: 'List a Ministry’s open Swap requests per Schedule',
          description:
            'Open requests, and expired ones until their Shift ends, grouped by Schedule (Cycle) with the open count per Schedule. Includes the Volunteer’s note, so only the Ministry’s leaders and ChurchAdmins may read it; anyone else gets 404.',
          params: z.object({ ministryId: ministryIdSchema }),
          querystring: leaderSwapRequestsQuerySchema,
          response: {
            200: leaderSwapRequestsResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        const { cycleId, status } = request.query;
        const { churchId, userId } = request;
        // Concealed: no 403 first, so a caller cannot tell a foreign Ministry from a missing one.
        await assertPermittedMinistry({
          authorityGuard: this.authorityGuard,
          request,
          permission: 'scheduling:swap-requests.view',
          ministryId,
        });
        return reply.send(
          await this.swapRequestListManager.listForLeader({
            churchId,
            ministryId,
            cycleId,
            status,
            userId,
          }),
        );
      },
    );

    app.get(
      '/:ministryId/swap-requests/:swapRequestId',
      {
        schema: {
          tags: ['swap-requests'],
          operationId: 'getMinistrySwapRequest',
          summary: 'Read one of a Ministry’s Swap requests, in any status',
          description:
            'Any request of the Ministry, resolved ones included: the spot it was raised on (named even after its Assignment is gone), its status (`expired` also once a still-open request’s Shift started), who covered it (absent when the spot was left open), who resolved it and when, the reason and the leader’s messages. Only the Ministry’s leaders and ChurchAdmins may read it; anyone else, another Ministry’s request or an unknown one gets 404.',
          params: z.object({
            ministryId: ministryIdSchema,
            swapRequestId: swapRequestIdSchema,
          }),
          response: {
            200: leaderSwapRequestReadSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request) => {
        const { ministryId, swapRequestId } = request.params;
        await assertPermittedMinistry({
          authorityGuard: this.authorityGuard,
          request,
          permission: 'scheduling:swap-requests.view',
          ministryId,
        });
        return this.swapRequestListManager.readForLeader({
          churchId: request.churchId,
          ministryId,
          swapRequestId,
        });
      },
    );

    app.post(
      '/:ministryId/swap-requests/:swapRequestId/keep',
      {
        schema: {
          tags: ['swap-requests'],
          operationId: 'keepSwapRequest',
          summary:
            'Keep the Volunteer on the Assignment and answer the request',
          description:
            'Close an open, not-started Swap request as kept, with an optional reply, and tell the Volunteer once its undo window ends; answers that window. The Assignment is not changed. Only the Ministry’s leaders and ChurchAdmins may; anyone else, or an unknown request, gets 404. 409 when the request is already closed or its Shift has started.',
          params: z.object({
            ministryId: ministryIdSchema,
            swapRequestId: swapRequestIdSchema,
          }),
          body: keepSwapRequestBodySchema,
          response: {
            200: undoWindowResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request) => {
        const { ministryId, swapRequestId } = request.params;
        const body = request.body;
        const { churchId, userId } = request;
        await assertPermittedMinistry({
          authorityGuard: this.authorityGuard,
          request,
          permission: 'scheduling:swap-requests.change',
          ministryId,
        });
        return this.swapRequestManager.keep({
          churchId,
          userId,
          ministryId,
          swapRequestId,
          reply: body.reply,
        });
      },
    );

    app.post(
      '/:ministryId/swap-requests/:swapRequestId/cover',
      {
        schema: {
          tags: ['swap-requests'],
          operationId: 'coverSwapRequest',
          summary:
            'Cover a Swap request: replace the Volunteer or leave the spot open',
          description:
            'In one transaction: replaces the requester on the Assignment with `replacementVolunteerId`, or removes them and leaves the spot open when it is absent, under the board’s rules (a Ministry member with the Role, not double-booked, Shift not started); closes the request as covered with the messages and who took the spot; and tells the requester (and the new person) once its undo window ends, leaving the change out of the next schedule updated. Answers that window. Only the Ministry’s leaders and ChurchAdmins may; anyone else, or an unknown request, gets 404. 409 SWAP_REQUEST_NOT_OPEN when the request is closed (another resolver won) or its Shift has started; 409 HARD_CONSTRAINT_VIOLATION when the replacement breaks a board rule.',
          params: z.object({
            ministryId: ministryIdSchema,
            swapRequestId: swapRequestIdSchema,
          }),
          body: coverSwapRequestBodySchema,
          response: {
            200: undoWindowResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: coverSwapRequestConflictSchema,
          },
        },
      },
      async (request) => {
        const { ministryId, swapRequestId } = request.params;
        const { replacementVolunteerId, reply, placedMessage } = request.body;
        const { churchId, userId } = request;
        await assertPermittedMinistry({
          authorityGuard: this.authorityGuard,
          request,
          permission: 'scheduling:swap-requests.change',
          ministryId,
        });
        return this.swapRequestManager.cover({
          churchId,
          userId,
          ministryId,
          swapRequestId,
          replacementVolunteerId: replacementVolunteerId
            ? VolunteerId.from(replacementVolunteerId)
            : undefined,
          reply,
          placedMessage,
        });
      },
    );

    app.post(
      '/:ministryId/swap-requests/:swapRequestId/undo',
      {
        schema: {
          tags: ['swap-requests'],
          operationId: 'undoSwapRequest',
          summary: 'Undo the caller’s keep or cover of a Swap request',
          description:
            'Within the undo window a keep or cover answered, reopens the request as it was (reason, raise time and mark kept; outcome and messages cleared) and cancels its held Notifications, so nobody is ever told. Undoing a cover also restores the requester’s Assignment under its original id, removes the replacement’s and reverts both people’s last-told baseline, under the board’s rules. Only the person who kept it (403 otherwise). Only the Ministry’s leaders and ChurchAdmins may call it; anyone else, or an unknown request, gets 404. 409 UNDO_WINDOW_CLOSED once the window has ended or for another window’s key; 409 SWAP_REQUEST_CHANGED when the Assignment was moved, removed or asked about again since, or, for a cover, when the spot or either person’s Shifts changed so the board’s rules no longer allow the restore. A refusal changes nothing.',
          params: z.object({
            ministryId: ministryIdSchema,
            swapRequestId: swapRequestIdSchema,
          }),
          body: undoSwapRequestBodySchema,
          response: {
            204: z.null(),
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId, swapRequestId } = request.params;
        const { churchId, userId } = request;
        await assertPermittedMinistry({
          authorityGuard: this.authorityGuard,
          request,
          permission: 'scheduling:swap-requests.change',
          ministryId,
        });
        await this.swapRequestManager.undo({
          churchId,
          userId,
          ministryId,
          swapRequestId,
          undoKey: UndoKey.from(request.body.undoKey),
        });
        return reply.status(204).send(null);
      },
    );

    const markSchema = ({
      operationId,
      summary,
      description,
    }: MarkRouteDocs) => ({
      tags: ['swap-requests'],
      operationId,
      summary,
      description,
      params: z.object({
        ministryId: ministryIdSchema,
        swapRequestId: swapRequestIdSchema,
      }),
      response: {
        204: z.null(),
        ...authErrorResponses,
        404: errorResponseSchema,
        409: errorResponseSchema,
      },
    });

    app.put(
      '/:ministryId/swap-requests/:swapRequestId/mark',
      {
        schema: {
          ...markSchema({
            operationId: 'markSwapRequest',
            summary: 'Mark a Swap request as being looked into by the caller',
            description:
              'Sets the “looking into it” mark to the caller, taking it over from anyone else. `shared` shows it to the Volunteer who raised the request: a fresh mark without it is unshared, a takeover keeps the current choice, and clearing the mark unshares it. Sends nothing; the Volunteer sees it only when shared. Only the Ministry’s leaders and ChurchAdmins may; anyone else, or an unknown request, gets 404. 409 when the request is closed or its Shift has started.',
          }),
          body: markSwapRequestBodySchema,
        },
      },
      async (request, reply) => {
        const command = await this.markCommand({
          request,
          ...request.params,
        });
        await this.swapRequestManager.mark({
          ...command,
          shared: request.body?.shared,
        });
        return reply.status(204).send(null);
      },
    );

    app.delete(
      '/:ministryId/swap-requests/:swapRequestId/mark',
      {
        schema: markSchema({
          operationId: 'unmarkSwapRequest',
          summary: 'Clear the caller’s “looking into it” mark',
          description:
            'Clears the mark when the caller holds it; another person’s mark is left as is. Sends nothing. Only the Ministry’s leaders and ChurchAdmins may; anyone else, or an unknown request, gets 404. 409 when the request is closed or its Shift has started.',
        }),
      },
      async (request, reply) => {
        await this.swapRequestManager.unmark(
          await this.markCommand({ request, ...request.params }),
        );
        return reply.status(204).send(null);
      },
    );
  }

  /** Authorizes the caller for the Ministry and names the mark they act on. */
  private async markCommand({
    request,
    ministryId,
    swapRequestId,
  }: MarkTargetInput): Promise<UnmarkSwapRequestCommand> {
    const { churchId, userId } = request;
    await assertPermittedMinistry({
      authorityGuard: this.authorityGuard,
      request,
      permission: 'scheduling:swap-requests.change',
      ministryId,
    });
    return { churchId, userId, ministryId, swapRequestId };
  }
}
