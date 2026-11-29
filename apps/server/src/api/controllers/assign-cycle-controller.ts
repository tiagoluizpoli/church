import type { AppConfig } from '@church/app-config';
import { z } from 'zod';
import { CycleId, MinistryId } from '../../domain/branded-ids';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAssignmentManager } from '../../domain/contracts/application/assignment-manager';
import type { IAssignmentProposalManager } from '../../domain/contracts/application/assignment-proposal-manager';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IScheduleBuilderReader } from '../../domain/contracts/application/schedule-builder-reader';
import type { ISchedulePublisher } from '../../domain/contracts/application/schedule-publisher';
import type { SessionGateway } from '../../domain/contracts/infrastructure';
import type { FastifyTypedInstance } from '../../main/fastify/types';
import { createActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { assertAllowedDecision } from '../auth/authority-access';
import type { FastifyController } from '../contracts/fastify-controller';
import {
  applyAssignmentProposalBodySchema,
  assignMapper,
  assignmentProposalOutcomeResponseSchema,
  assignmentProposalResponseSchema,
} from '../dtos/assign.dto';
import {
  assignmentMapper,
  auditListResponseSchema,
} from '../dtos/assignment.dto';
import { cycleParamsSchema } from '../dtos/cycle.dto';
import {
  cycleBuilderMapper,
  cycleBuilderResponseSchema,
  publishCycleBodySchema,
  publishCycleMapper,
  publishCycleResponseSchema,
} from '../dtos/cycle-builder.dto';
import {
  authErrorResponses,
  errorResponseSchema,
} from '../dtos/error-response.dto';
import { idSchema } from '../dtos/id.dto';
import { requestCaller } from '../utils/request-caller';
import type { AssignCycleControllerDependencies } from './assign-cycle-controller.types';

const cycleMinistryQuerySchema = z.object({ ministryId: idSchema });

/**
 * Assign routes for one Ministry's Schedule across a Cycle, under `/assign`:
 * the builder view, the audit log, the Assignment proposal, publishing and
 * sending updates.
 */
export class AssignCycleController implements FastifyController {
  readonly prefix = '/assign';

  private readonly scheduleBuilderReader: IScheduleBuilderReader;
  private readonly assignmentProposalManager: IAssignmentProposalManager;
  private readonly schedulePublisher: ISchedulePublisher;
  private readonly assignmentManager: IAssignmentManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;

  private readonly parked: AppConfig['parked'];

  constructor({
    scheduleBuilderReader,
    assignmentProposalManager,
    schedulePublisher,
    assignmentManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    config,
  }: AssignCycleControllerDependencies) {
    this.scheduleBuilderReader = scheduleBuilderReader;
    this.assignmentProposalManager = assignmentProposalManager;
    this.schedulePublisher = schedulePublisher;
    this.assignmentManager = assignmentManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
    const { parked } = config;
    this.parked = parked;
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
      '/cycles/:cycleId/builder',
      {
        schema: {
          params: cycleParamsSchema,
          tags: ['assign'],
          operationId: 'getCycleBuilderData',
          summary: 'Get cycle builder data for a Ministry',
          description:
            "Get a Ministry's schedule-building view of a Cycle: its MinistryParticipations, Shifts, ShiftRequirements, and Assignments.",
          querystring: cycleMinistryQuerySchema,
          response: {
            200: cycleBuilderResponseSchema,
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
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const view = await this.scheduleBuilderReader.getCycleBuilderData({
          churchId: request.churchId,
          cycleId: CycleId.from(cycleId),
          ministryId: MinistryId.from(ministryId),
          userId: request.userId,
        });
        return reply.send(cycleBuilderMapper.toResponse(view));
      },
    );

    if (this.parked.auditPanel) {
      app.get(
        '/cycles/:cycleId/audit',
        {
          schema: {
            params: cycleParamsSchema,
            tags: ['assign'],
            operationId: 'getCycleAuditLog',
            summary: "Get a Ministry's Assignment audit log for a cycle",
            description:
              "List a Ministry's Assignment audit entries across an entire Cycle.",
            querystring: cycleMinistryQuerySchema,
            response: {
              200: auditListResponseSchema,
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
            ministryId: MinistryId.from(ministryId),
          });
          await assertAllowedDecision({
            authorityGuard: this.authorityGuard,
            request,
            allowed: decision.allowed,
          });

          const items = await this.assignmentManager.listAuditLogForCycle({
            churchId: request.churchId,
            cycleId: CycleId.from(cycleId),
            ministryId: MinistryId.from(ministryId),
          });
          return reply.send(assignmentMapper.auditListToResponse(items));
        },
      );
    }

    app.get(
      '/cycles/:cycleId/assignment-proposal',
      {
        schema: {
          params: cycleParamsSchema,
          tags: ['assign'],
          operationId: 'getAssignmentProposal',
          summary: "Propose Assignments for a Ministry's Schedule",
          description:
            'Compute a deterministic Assignment proposal for one Schedule between asking for availability and publishing. Writes nothing.',
          querystring: cycleMinistryQuerySchema,
          response: {
            200: assignmentProposalResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId } = request.query;

        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const proposal =
          await this.assignmentProposalManager.getAssignmentProposal({
            churchId: request.churchId,
            cycleId: CycleId.from(cycleId),
            ministryId: MinistryId.from(ministryId),
          });
        return reply.send(assignMapper.proposalToResponse(proposal));
      },
    );

    app.post(
      '/cycles/:cycleId/assignment-proposal/apply',
      {
        schema: {
          params: cycleParamsSchema,
          tags: ['assign'],
          operationId: 'applyAssignmentProposal',
          summary: 'Apply a reviewed Assignment proposal',
          description:
            'Create the reviewed additions, less any excludedAdditions, once, atomically, as pending Assignments. A retry with the same applicationKey returns the committed outcome. Never publishes or notifies.',
          querystring: cycleMinistryQuerySchema,
          body: applyAssignmentProposalBodySchema,
          response: {
            200: assignmentProposalOutcomeResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId } = request.query;

        // Checked again on every attempt, recovery included.
        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const { applicationKey, reviewToken } = request.body;
        const outcome =
          await this.assignmentProposalManager.applyAssignmentProposal({
            churchId: request.churchId,
            cycleId: CycleId.from(cycleId),
            ministryId: MinistryId.from(ministryId),
            actorId: request.userId,
            applicationKey,
            reviewToken,
            ...assignMapper.reviewedAdditionsFromBody(request.body),
          });
        return reply.send(assignMapper.proposalOutcomeToResponse(outcome));
      },
    );

    app.post(
      '/cycles/:cycleId/publish',
      {
        schema: {
          params: cycleParamsSchema,
          tags: ['assign'],
          operationId: 'publishCycle',
          summary: "Publish a Ministry's schedule for a cycle",
          description:
            'Publish every eligible MinistryParticipation in a Cycle for a Ministry in one batch, making its schedules visible to Volunteers.',
          querystring: cycleMinistryQuerySchema,
          body: publishCycleBodySchema,
          response: {
            200: publishCycleResponseSchema,
            409: errorResponseSchema,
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
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });

        const body = request.body;
        const view = await this.schedulePublisher.publishCycle({
          churchId: request.churchId,
          cycleId: CycleId.from(cycleId),
          ministryId: MinistryId.from(ministryId),
          userId: request.userId,
          confirmBelowFull: body.confirmBelowFull,
        });
        return reply.send(publishCycleMapper.toResponse(view));
      },
    );

    app.post(
      '/cycles/:cycleId/send-updates',
      {
        schema: {
          params: cycleParamsSchema,
          tags: ['assign'],
          operationId: 'sendScheduleUpdates',
          summary: 'Send Schedule updates',
          querystring: cycleMinistryQuerySchema,
          response: {
            200: z.object({ notifiedCount: z.number() }),
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { cycleId } = request.params;
        const { ministryId } = request.query;
        const decision = await this.authorityGuard.decideManageMinistry({
          ...requestCaller({ request }),
          ministryId: MinistryId.from(ministryId),
        });
        await assertAllowedDecision({
          authorityGuard: this.authorityGuard,
          request,
          allowed: decision.allowed,
        });
        const result = await this.schedulePublisher.sendScheduleUpdates({
          churchId: request.churchId,
          cycleId: CycleId.from(cycleId),
          ministryId: MinistryId.from(ministryId),
          userId: request.userId,
        });
        return reply.send(result);
      },
    );
  }
}
