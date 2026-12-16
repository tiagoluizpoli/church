import { z } from 'zod';
import type { IAvailabilityCheckManager } from '../../domain/contracts/application/availability-check-manager';
import type { IPrepareManager } from '../../domain/contracts/application/prepare-manager';
import type { IScheduleReadModel } from '../../domain/contracts/application/schedule-read-model';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import { assertParticipationScope } from '../auth/scheduling-authority-access';
import {
  askPreviewResponseSchema,
  cycleParticipationQuerystringSchema,
  cycleParticipationResponseSchema,
  headcountBelowAssignedResponseSchema,
  participationEventTimeBlockViewSchema,
  participationMapper,
  preparationMapper,
  preparationRouteParamsSchema,
  preparationValidationErrorResponseSchema,
  savePreparationBodySchema,
  scheduleSummaryListResponseSchema,
  shiftHasResponsesResponseSchema,
} from '../dtos/participation.dto';
import type { PrepareParticipationControllerDependencies } from './prepare-participation-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertAllowedDecision } from '@/modules/core/api/auth/authority-access';
import { cycleParamsSchema } from '@/modules/core/api/dtos/cycle.dto';
import {
  ministryIdSchema,
  ministryParamsSchema,
} from '@/modules/core/api/dtos/id.dto';
import { requestCaller } from '@/modules/core/api/utils/request-caller';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

const cycleParticipationQuerySchema = z.object({
  ministryId: ministryIdSchema,
});

/**
 * Prepare routes over one Ministry's MinistryParticipation: its Cycle view,
 * the Ask preview, its per-Cycle summaries and one block's preparation.
 *
 * The three `/prepare` controllers register in route order (schedules,
 * participation, availability), which fixes the OpenAPI path order the
 * generated web client follows.
 */
export class PrepareParticipationController implements FastifyController {
  readonly prefix = '/prepare';

  private readonly prepareManager: IPrepareManager;
  private readonly scheduleReadModel: IScheduleReadModel;
  private readonly availabilityCheckManager: IAvailabilityCheckManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly schedulingAuthority: ISchedulingAuthority;

  constructor({
    prepareManager,
    scheduleReadModel,
    availabilityCheckManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    schedulingAuthority,
  }: PrepareParticipationControllerDependencies) {
    this.prepareManager = prepareManager;
    this.scheduleReadModel = scheduleReadModel;
    this.availabilityCheckManager = availabilityCheckManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
    this.schedulingAuthority = schedulingAuthority;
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
      '/cycles/:cycleId/participation',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'getCycleParticipation',
          params: cycleParamsSchema,
          summary: "Get a Ministry's prepare view of a cycle",
          description:
            "Get a Ministry's MinistryParticipation prepare state across every Event in a Cycle. `day` (church-local date), `q` (block label or Event title), a time window (`timeMode` starts, ends or within, with `timeFrom`/`timeTo` as church-local HH:mm; either bound may be omitted) and `needsAttention` (served blocks with a Shift lacking a headcount) filter the blocks; Events left with none are dropped. Blocks come ordered by start then id. `dayMarkers` and `totals` always describe the unfiltered Cycle.",
          querystring: cycleParticipationQuerystringSchema,
          response: {
            200: cycleParticipationResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const {
          ministryId,
          day,
          q,
          timeMode,
          timeFrom,
          timeTo,
          needsAttention,
        } = request.query;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId,
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const view = await this.prepareManager.getCycleParticipation({
          churchId: request.churchId,
          cycleId,
          ministryId,
          filters: {
            day,
            q,
            needsAttention,
            timeWindow: { mode: timeMode, start: timeFrom, end: timeTo },
          },
        });
        return reply.send(participationMapper.cycleViewToResponse(view));
      },
    );

    app.get(
      '/cycles/:cycleId/ask-preview',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'getAskPreview',
          params: cycleParamsSchema,
          summary: 'Preview what an Ask for availability would cover',
          description:
            'Read the eligible Volunteer count, served Shift and Event counts, flagged blocks and needed Roles nobody holds for one Ministry in one Cycle. Writes nothing; a Ministry serving nothing answers zeroes.',
          querystring: cycleParticipationQuerySchema,
          response: {
            200: askPreviewResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId } = request.query;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId,
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const preview = await this.availabilityCheckManager.getAskPreview({
          churchId: request.churchId,
          cycleId,
          ministryId,
        });
        return reply.send(preview);
      },
    );

    app.get(
      '/ministries/:ministryId/cycles-summary',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'listScheduleSummaries',
          params: ministryParamsSchema,
          summary: "List a Ministry's cycle prepare summaries",
          description:
            "List summaries of a Ministry's MinistryParticipation prepare progress across its Cycles.",
          response: {
            200: scheduleSummaryListResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId,
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const views = await this.scheduleReadModel.listScheduleSummaries({
          churchId: request.churchId,
          ministryId,
        });
        return reply.send(
          participationMapper.scheduleSummaryListToResponse(views),
        );
      },
    );

    app.put(
      '/participations/:participationId/event-time-blocks/:eventTimeBlockId/preparation',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'saveEventTimeBlockPreparation',
          params: preparationRouteParamsSchema,
          summary: "Save one EventTimeBlock's preparation",
          description:
            'Apply the complete desired Serves, Shift split and headcounts of one EventTimeBlock in one transaction. Omitted or zero headcounts remove their ShiftRequirement; other blocks are untouched. Serving with neither split nor headcounts opts a block with no Shifts in from the Usual setup. A headcount cannot drop below its active Assignments. Re-splitting, deleting a Shift or opting out is refused while an affected Shift carries UnavailableShift marks or active Assignments. A block under a cancelled Event or EventTimeBlock is refused as EVENT_CANCELLED or EVENT_TIME_BLOCK_CANCELLED.',
          body: savePreparationBodySchema,
          response: {
            200: participationEventTimeBlockViewSchema,
            400: errorResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: z.union([
              headcountBelowAssignedResponseSchema,
              shiftHasResponsesResponseSchema,
              errorResponseSchema,
            ]),
            422: preparationValidationErrorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { participationId, eventTimeBlockId } = request.params;
        await assertParticipationScope({
          authorityGuard: this.authorityGuard,
          schedulingAuthority: this.schedulingAuthority,
          request,
          participationId,
        });

        const view = await this.prepareManager.savePreparation({
          churchId: request.churchId,
          participationId,
          eventTimeBlockId,
          ...preparationMapper.fromBody(request.body),
        });
        return reply.send(
          participationMapper.eventTimeBlockViewToResponse(view),
        );
      },
    );
  }
}
