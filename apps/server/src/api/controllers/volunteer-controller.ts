import { z } from 'zod';
import { ShiftId, type VolunteerId } from '../../domain/branded-ids';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IVolunteerManager } from '../../domain/contracts/application/volunteer-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';
import { AssignmentAccessDeniedError } from '../../domain/errors/assignment-access-denied';
import { CheckAccessDeniedError } from '../../domain/errors/check-access-denied';
import { IsolationBreachError } from '../../domain/errors/isolation-breach-error';
import type { FastifyTypedInstance } from '../../main/fastify/types';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import type { FastifyController } from '../contracts/fastify-controller';
import {
  authErrorResponses,
  errorResponseSchema,
} from '../dtos/error-response.dto';
import {
  assignmentParamsSchema,
  cycleIdSchema,
  ministryParamsSchema,
} from '../dtos/id.dto';
import {
  answerAvailabilityCheckBodySchema,
  answerConflictResponseSchema,
  assignmentDetailResponseSchema,
  availabilityCheckDetailResponseSchema,
  availabilityCheckListQuerystringSchema,
  availabilityCheckListResponseSchema,
  availabilityCheckParamsSchema,
  dashboardResponseSchema,
  ministryScheduleResponseSchema,
  volunteerMapper,
} from '../dtos/volunteer.dto';
import { hideAsNotFound } from '../utils/hide-as-not-found';
import type { VolunteerControllerDependencies } from './volunteer-controller.types';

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

export class VolunteerController implements FastifyController {
  readonly prefix = '/volunteer';
  // `request.volunteerId as VolunteerId` below: this
  // controller's preValidation hook requires a Volunteer profile for every
  // route, so `volunteerId` is always present here despite being optional
  // on `FastifyRequest`.

  private readonly volunteerManager: IVolunteerManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;

  constructor({
    volunteerManager,
    activeChurchResolver,
    sessionGateway,
  }: VolunteerControllerDependencies) {
    this.volunteerManager = volunteerManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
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
      requireVolunteer: true,
    });

    app.get(
      '/dashboard',
      {
        schema: {
          tags: ['volunteer'],
          operationId: 'getVolunteerDashboard',
          summary: "Get the caller's Volunteer dashboard",
          description:
            "Get the current Volunteer's dashboard summary for the Active Church.",
          response: { 200: dashboardResponseSchema, ...authErrorResponses },
        },
      },
      async (request, reply) => {
        const dashboard = await this.volunteerManager.getDashboard({
          userId: request.userId,
          volunteerId: request.volunteerId as VolunteerId,
          churchId: request.churchId,
        });
        return reply.send(volunteerMapper.dashboardToResponse(dashboard));
      },
    );

    app.get(
      '/assignments/:assignmentId',
      {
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
        return reply.send(volunteerMapper.ministryScheduleToResponse(schedule));
      },
    );

    app.get(
      '/availability-checks',
      {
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
          this.volunteerManager.listAvailabilityChecks({ ...owner, state }),
          this.volunteerManager.countAvailabilityChecks(owner),
        ]);
        return reply.send(
          volunteerMapper.availabilityCheckPageToResponse({
            summaries,
            counts,
          }),
        );
      },
    );

    app.get(
      '/availability-checks/:checkId',
      {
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
          volunteerMapper.availabilityCheckDetailToResponse(detail),
        );
      },
    );

    app.put(
      '/availability-checks/:checkId/answer',
      {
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
          volunteerMapper.availabilityCheckDetailToResponse(detail),
        );
      },
    );
  }
}
