import { CycleId, MinistryId } from '../../domain/branded-ids';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IScheduleReadModel } from '../../domain/contracts/application/schedule-read-model';
import type { SessionGateway } from '../../domain/contracts/infrastructure';
import type { FastifyTypedInstance } from '../../main/fastify/types';
import { createActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { resolveLeadershipScope } from '../auth/authority-access';
import type { FastifyController } from '../contracts/fastify-controller';
import {
  authErrorResponses,
  errorResponseSchema,
} from '../dtos/error-response.dto';
import { withDefaultPageLimit } from '../dtos/page-limit.dto';
import {
  participationMapper,
  scheduleInsightsResponseSchema,
  scheduleListQuerystringSchema,
  scheduleListResponseSchema,
  scheduleResponseSchema,
  scheduleRouteParamsSchema,
} from '../dtos/participation.dto';
import type { PrepareScheduleControllerDependencies } from './prepare-schedule-controller.types';

/**
 * Prepare routes over the caller's Schedules: the list, staffing trends and
 * one Schedule, scoped to the Ministries the caller leads.
 *
 * The three `/prepare` controllers register in route order (schedules,
 * participation, availability), which fixes the OpenAPI path order the
 * generated web client follows.
 */
export class PrepareScheduleController implements FastifyController {
  readonly prefix = '/prepare';

  private readonly scheduleReadModel: IScheduleReadModel;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly schedulePageSize: number;
  private readonly scheduleMaxPageSize: number;

  constructor({
    scheduleReadModel,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    config,
  }: PrepareScheduleControllerDependencies) {
    this.schedulePageSize = config.schedules.pageSize;
    this.scheduleMaxPageSize = config.schedules.maxPageSize;
    this.scheduleReadModel = scheduleReadModel;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    app.addHook(
      'preValidation',
      createActiveChurchPreValidation({
        resolver: this.activeChurchResolver,
        sessionGateway: this.sessionGateway,
      }),
    );

    app.get(
      '/schedules',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'listSchedules',
          summary: "List the caller's Schedules",
          description:
            "List one row per Ministry and Cycle with its derived stage: every active Ministry for a ChurchAdmin, the led ones for a leader. `period` picks Sent Cycles (`current`, the default), Past Cycles or both. Ministry, stage, search (Ministry or Cycle name) and `attention` (current Schedules that wait on the leader: not serving excluded, Published only with an open Swap request) filters combine before pagination. Current Schedules come first by stage (to prepare, asking, assigning, published, not serving), then Past ones; within each, newest Cycle first, then Ministry name. `counts` covers the caller's current Schedules per stage: it ignores the filters and the cursor, so every page repeats the same values.",
          querystring: withDefaultPageLimit({
            querystring: scheduleListQuerystringSchema,
            maxPageSize: this.scheduleMaxPageSize,
            pageSize: this.schedulePageSize,
          }),
          response: {
            200: scheduleListResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = request;
        const scope = await resolveLeadershipScope({
          authorityGuard: this.authorityGuard,
          request,
        });

        const { cursor, limit, ministryId, ...filters } = request.query;
        const page = await this.scheduleReadModel.listSchedules({
          churchId,
          ministryIds: scope.kind === 'church' ? undefined : scope.ministryIds,
          filters: {
            ...filters,
            ministryId: ministryId ? MinistryId.from(ministryId) : undefined,
          },
          cursor,
          limit,
        });
        return reply.send(participationMapper.scheduleListToResponse(page));
      },
    );

    app.get(
      '/insights',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'getScheduleInsights',
          summary: "Staffing trends of the caller's Schedules",
          description:
            "Totals over the caller's Ministries (every active one for a ChurchAdmin, the led ones for a leader): for each of the latest six Sent or Past Cycles, oldest first, the requirement headcount (`needed`), the seats held by a draft or pending assignment (`filled`, capped per requirement), and availability checks asked and answered; plus, for the Cycle running on the Church's today (else the latest), the same staffing totals per serving Ministry, least covered first, then by name. Cancelled Events, inactive blocks and archived Ministries, Sectors and Roles are left out.",
          response: {
            200: scheduleInsightsResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = request;
        const scope = await resolveLeadershipScope({
          authorityGuard: this.authorityGuard,
          request,
        });
        const insights = await this.scheduleReadModel.getScheduleInsights({
          churchId,
          ministryIds: scope.kind === 'church' ? undefined : scope.ministryIds,
        });
        return reply.send(insights);
      },
    );

    app.get(
      '/schedules/:ministryId/:cycleId',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'getSchedule',
          summary: "Get one of the caller's Schedules",
          description:
            "Read one Ministry's Schedule of one Sent or Past Cycle, shaped as a `listSchedules` row. 404 when the Ministry is archived or outside the caller's led Ministries (a ChurchAdmin reaches every active one), the Cycle is a Draft, or either is unknown.",
          params: scheduleRouteParamsSchema,
          response: {
            200: scheduleResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = request;
        const scope = await resolveLeadershipScope({
          authorityGuard: this.authorityGuard,
          request,
        });
        const { ministryId, cycleId } = request.params;
        const schedule = await this.scheduleReadModel.getSchedule({
          churchId,
          ministryIds: scope.kind === 'church' ? undefined : scope.ministryIds,
          ministryId: MinistryId.from(ministryId),
          cycleId: CycleId.from(cycleId),
        });
        return reply.send(participationMapper.scheduleToResponse(schedule));
      },
    );
  }
}
