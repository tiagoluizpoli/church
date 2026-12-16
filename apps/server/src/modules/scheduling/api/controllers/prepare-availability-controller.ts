import { z } from 'zod';
import type { IAvailabilityCheckManager } from '../../domain/contracts/application/availability-check-manager';
import {
  answersQuerystringSchema,
  answersResponseSchema,
  askBlockedFlaggedShiftsResponseSchema,
  askScheduleBodySchema,
  askScheduleResponseSchema,
  availabilityDeadlineResponseSchema,
  preparationValidationErrorResponseSchema,
  remindOnCooldownResponseSchema,
  remindScheduleBodySchema,
  remindScheduleResponseSchema,
  setAvailabilityDeadlineBodySchema,
} from '../dtos/participation.dto';
import type { PrepareAvailabilityControllerDependencies } from './prepare-availability-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertAllowedDecision } from '@/modules/core/api/auth/authority-access';
import { cycleParamsSchema } from '@/modules/core/api/dtos/cycle.dto';
import { requestCaller } from '@/modules/core/api/utils/request-caller';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { withPageLimit } from '@/shared/api/dtos/page-limit.dto';

/**
 * Prepare routes over a Schedule's Ask for availability: the Ask, its
 * Deadline, Remind and the Answers.
 *
 * The three `/prepare` controllers register in route order (schedules,
 * participation, availability), which fixes the OpenAPI path order the
 * generated web client follows.
 */
export class PrepareAvailabilityController implements FastifyController {
  readonly prefix = '/prepare';

  private readonly availabilityCheckManager: IAvailabilityCheckManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly answersMaxPageSize: number;

  constructor({
    availabilityCheckManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    config,
  }: PrepareAvailabilityControllerDependencies) {
    this.answersMaxPageSize = config.people.answersMaxPageSize;
    this.availabilityCheckManager = availabilityCheckManager;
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

    app.post(
      '/cycles/:cycleId/ask-availability',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'askScheduleAvailability',
          params: cycleParamsSchema,
          summary: 'Ask availability for a Schedule',
          description:
            "Move every MinistryParticipation of a Ministry's Schedule to availability_requested, write the ask record, spawn one AvailabilityCheck per Volunteer holding a needed Role and notify each, in one transaction. Refused while a served Shift is flagged, with zero eligible Volunteers, and on a repeat Ask.",
          body: askScheduleBodySchema,
          response: {
            200: askScheduleResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: z.union([
              askBlockedFlaggedShiftsResponseSchema,
              errorResponseSchema,
            ]),
            422: preparationValidationErrorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId, answerBy } = request.body;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const result = await this.availabilityCheckManager.askSchedule({
          churchId: request.churchId,
          ministryId: MinistryId.from(ministryId),
          cycleId,
          answerBy,
        });
        return reply.send(result);
      },
    );

    app.put(
      '/cycles/:cycleId/availability-deadline',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'setAvailabilityDeadline',
          params: cycleParamsSchema,
          summary: "Set, move or clear a Schedule's Deadline",
          description:
            'Write the answer-by Deadline on the ask record, silently: no Notification is enqueued. Refused before the Ask, on a published Schedule and on a Past Cycle.',
          body: setAvailabilityDeadlineBodySchema,
          response: {
            200: availabilityDeadlineResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
            422: preparationValidationErrorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId, answerBy } = request.body;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        await this.availabilityCheckManager.setDeadline({
          churchId: request.churchId,
          ministryId: MinistryId.from(ministryId),
          cycleId,
          answerBy,
        });
        return reply.send({ answerBy });
      },
    );

    app.post(
      '/cycles/:cycleId/remind-availability',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'remindSchedule',
          params: cycleParamsSchema,
          summary: 'Remind a Schedule',
          description:
            'In one transaction, create checks and enqueue availability_opened for newly eligible Volunteers, enqueue availability_reminder for every not-confirmed check and stamp the cooldown, even with zero recipients. On a published Schedule it opens no check and reminds only the not-confirmed checks with a Shift that still has an unfilled spot and has not started. Refused before the Ask, on a Past Cycle and inside the cooldown.',
          body: remindScheduleBodySchema,
          response: {
            200: remindScheduleResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: z.union([remindOnCooldownResponseSchema, errorResponseSchema]),
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId } = request.body;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const result = await this.availabilityCheckManager.remindSchedule({
          churchId: request.churchId,
          ministryId: MinistryId.from(ministryId),
          cycleId,
        });
        return reply.send(result);
      },
    );

    app.get(
      '/cycles/:cycleId/availability-status',
      {
        schema: {
          tags: ['prepare'],
          operationId: 'getCycleAvailabilityStatus',
          params: cycleParamsSchema,
          summary: "Get the Answers to a Schedule's Ask",
          description:
            'List the asked Volunteers with their marks and relevant Shift totals, plus the confirmed counts, per-status `counts`, Deadline and Remind cooldown. `status` (pending, available, unavailable) and `q` (name search) filter the list; `limit` pages it by `cursor` (omitted, every match comes back) ordered by name then id, and `nextCursor` is null on the last page. `asked`, `confirmed` and `counts` ignore the filters.',
          querystring: withPageLimit({
            querystring: answersQuerystringSchema,
            maxPageSize: this.answersMaxPageSize,
          }),
          response: {
            200: answersResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId, status, q, cursor, limit } = request.query;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId,
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const answers =
          await this.availabilityCheckManager.listCycleCheckStatuses({
            churchId: request.churchId,
            cycleId,
            ministryId,
            status,
            q,
            cursor,
            limit,
          });
        return reply.send(answers);
      },
    );
  }
}
