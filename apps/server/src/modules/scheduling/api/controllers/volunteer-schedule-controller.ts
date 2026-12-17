import { z } from 'zod';
import { ShiftId } from '../../domain/branded-ids/shift-id';
import type { IVolunteerManager } from '../../domain/contracts/application/volunteer-manager';
import { AssignmentAccessDeniedError } from '../../domain/errors/assignment-access-denied';
import { CheckAccessDeniedError } from '../../domain/errors/check-access-denied';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import { createOwnPermissionHook } from '../auth/scheduling-authority-access';
import { assignmentParamsSchema } from '../dtos/scheduling-id.dto';
import {
  answerAvailabilityCheckBodySchema,
  answerConflictResponseSchema,
  assignmentDetailResponseSchema,
  availabilityCheckDetailResponseSchema,
  availabilityCheckListQuerystringSchema,
  availabilityCheckListResponseSchema,
  availabilityCheckParamsSchema,
  ministryScheduleResponseSchema,
  volunteerScheduleQuerystringSchema,
  volunteerScheduleResponseSchema,
  volunteerSchedulingMapper,
} from '../dtos/volunteer-scheduling.dto';
import type { VolunteerScheduleControllerDependencies } from './volunteer-schedule-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import {
  cycleIdSchema,
  ministryParamsSchema,
} from '@/modules/core/api/dtos/id.dto';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import { IsolationBreachError } from '@/modules/core/domain/errors/isolation-breach-error';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { hideAsNotFound } from '@/shared/api/utils/hide-as-not-found';

/**
 * What a Volunteer may not see of another's Assignment, AvailabilityCheck or
 * Ministry schedule; each route answers them as 404, as for a missing one.
 */
const PRIVATE_OBJECT_ERRORS = [
  AssignmentAccessDeniedError,
  CheckAccessDeniedError,
  IsolationBreachError,
];

const ministryScheduleQuerySchema = z.object({
  cycleId: cycleIdSchema,
  eventId: z.uuid().optional(),
  sectorId: z.uuid().optional(),
  mine: z.enum(['true']).optional(),
  search: z.string().trim().min(1).max(200).optional(),
});

/** The Volunteer's Scheduling screens, on the same prefix right after Core's Home. */
export class VolunteerSchedulingController implements FastifyController {
  readonly prefix = '/volunteer';
  // `request.volunteerId as VolunteerId` below: this
  // controller's preValidation hook requires a Volunteer profile for every
  // route, so `volunteerId` is always present here despite being optional
  // on `FastifyRequest`.

  private readonly volunteerManager: IVolunteerManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    volunteerManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: VolunteerScheduleControllerDependencies) {
    this.volunteerManager = volunteerManager;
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

    app.get(
      '/assignments/:assignmentId',
      {
        config: { ownPermission: 'scheduling:own-schedule.view' },
        schema: {
          tags: ['volunteer'],
          operationId: 'getAssignmentDetail',
          params: assignmentParamsSchema,
          summary: "Get one of the caller's Assignments",
          description:
            "Get one of the current Volunteer's own published Assignments with its Shift roster. Anyone else's, or one no longer on the schedule, is 404.",
          response: {
            200: assignmentDetailResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { assignmentId } = request.params;
        const detail = await hideAsNotFound({
          errors: PRIVATE_OBJECT_ERRORS,
          operation: () =>
            this.volunteerManager.getAssignmentDetail({
              assignmentId,
              userId: request.userId,
              volunteerId: request.volunteerId as VolunteerId,
              churchId: request.churchId,
            }),
        });
        return reply.send(detail);
      },
    );

    app.get(
      '/ministries/:ministryId/schedule',
      {
        config: { ownPermission: 'scheduling:own-schedule.view' },
        schema: {
          tags: ['volunteer'],
          operationId: 'getMinistrySchedule',
          params: ministryParamsSchema,
          querystring: ministryScheduleQuerySchema,
          summary: "Get the caller's published Ministry schedule",
          description:
            "Get the current Volunteer's published schedule within one Ministry.",
          response: {
            200: ministryScheduleResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        const { cycleId, eventId, sectorId, mine, search } = request.query;
        const schedule = await hideAsNotFound({
          errors: PRIVATE_OBJECT_ERRORS,
          operation: () =>
            this.volunteerManager.getMinistrySchedule({
              ministryId,
              cycleId,
              volunteerId: request.volunteerId as VolunteerId,
              churchId: request.churchId,
              filters: { eventId, sectorId, mine: mine === 'true', search },
            }),
        });
        return reply.send(
          volunteerSchedulingMapper.ministryScheduleToResponse(schedule),
        );
      },
    );

    app.get(
      '/availability-checks',
      {
        config: { ownPermission: 'scheduling:own-availability.view' },
        schema: {
          tags: ['volunteer'],
          operationId: 'listAvailabilityChecks',
          summary: "List the caller's AvailabilityChecks",
          querystring: availabilityCheckListQuerystringSchema,
          description:
            "List the current Volunteer's AvailabilityChecks. `state` narrows `checks` only: `counts` covers every state.",
          response: {
            200: availabilityCheckListResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const { state } = request.query;
        const owner = {
          volunteerId: request.volunteerId as VolunteerId,
          churchId: request.churchId,
        };
        const [summaries, counts] = await Promise.all([
          this.volunteerManager.listAvailabilityChecks({
            ...owner,
            state,
          }),
          this.volunteerManager.countAvailabilityChecks(owner),
        ]);
        return reply.send(
          volunteerSchedulingMapper.availabilityCheckPageToResponse({
            summaries,
            counts,
          }),
        );
      },
    );

    app.get(
      '/availability-checks/:checkId',
      {
        config: { ownPermission: 'scheduling:own-availability.view' },
        schema: {
          tags: ['volunteer'],
          operationId: 'getAvailabilityCheck',
          params: availabilityCheckParamsSchema,
          summary: "Get one of the caller's AvailabilityChecks",
          description:
            'Get the detail of a single AvailabilityCheck belonging to the current Volunteer.',
          response: {
            200: availabilityCheckDetailResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { checkId } = request.params;
        const detail = await hideAsNotFound({
          errors: PRIVATE_OBJECT_ERRORS,
          operation: () =>
            this.volunteerManager.getAvailabilityCheck({
              checkId,
              volunteerId: request.volunteerId as VolunteerId,
              churchId: request.churchId,
            }),
        });
        return reply.send(
          volunteerSchedulingMapper.availabilityCheckDetailToResponse(detail),
        );
      },
    );

    app.put(
      '/availability-checks/:checkId/answer',
      {
        config: { ownPermission: 'scheduling:own-availability.change' },
        schema: {
          tags: ['volunteer'],
          operationId: 'answerAvailabilityCheck',
          params: availabilityCheckParamsSchema,
          summary: 'Answer an AvailabilityCheck',
          description:
            "Record the current Volunteer's unavailable shifts — by Shift or by whole CalendarDay — against an AvailabilityCheck.",
          body: answerAvailabilityCheckBodySchema,
          response: {
            200: availabilityCheckDetailResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: answerConflictResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { checkId } = request.params;
        const body = request.body;
        const detail = await hideAsNotFound({
          errors: PRIVATE_OBJECT_ERRORS,
          operation: () =>
            this.volunteerManager.answerAvailabilityCheck({
              checkId,
              volunteerId: request.volunteerId as VolunteerId,
              churchId: request.churchId,
              shiftIds: body.shiftIds.map((shiftId) => ShiftId.from(shiftId)),
              wholeDayDates: body.wholeDayDates,
            }),
        });
        return reply.send(
          volunteerSchedulingMapper.availabilityCheckDetailToResponse(detail),
        );
      },
    );
  }
}

export class VolunteerScheduleController implements FastifyController {
  readonly prefix = '/volunteer';

  private readonly volunteerManager: IVolunteerManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    volunteerManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: VolunteerScheduleControllerDependencies) {
    this.volunteerManager = volunteerManager;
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

    app.get(
      '/schedule',
      {
        config: { ownPermission: 'scheduling:own-schedule.view' },
        schema: {
          tags: ['volunteer'],
          operationId: 'getPublishedVolunteerSchedule',
          summary: "Get the caller's published schedule",
          description:
            "List the current Volunteer's upcoming and in-progress Assignments from published MinistryParticipations, with the published Schedules of every Ministry they serve in. Search (trimmed, case-insensitive literal Event-title substring), `month` (`yyyy-MM` of the Shift start in the Church Timezone) and `ministryId` narrow `assignments` only: `counts`, `next` and `options` cover the whole list.",
          querystring: volunteerScheduleQuerystringSchema,
          response: {
            200: volunteerScheduleResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const schedule = await this.volunteerManager.getPublishedSchedule({
          // Non-null: this controller's preValidation requires a Volunteer profile.
          volunteerId: request.volunteerId as VolunteerId,
          churchId: request.churchId,
          filters: request.query,
        });
        return reply.send(schedule);
      },
    );
  }
}
