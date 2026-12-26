import { NotFoundError } from '@lunalabs/building-blocks';
import { z } from 'zod';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import { ShiftRequirementId } from '../../domain/branded-ids/shift-requirement-id';
import type { IAssignmentManager } from '../../domain/contracts/application/assignment-manager';
import type { IScheduleBuilderReader } from '../../domain/contracts/application/schedule-builder-reader';
import type { IScheduleReadModel } from '../../domain/contracts/application/schedule-read-model';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import {
  assertParticipationScope,
  assertShiftScope,
} from '../auth/scheduling-authority-access';
import {
  assignMapper,
  createParticipationAssignmentBodySchema,
  createParticipationAssignmentResponseSchema,
  eligibleVolunteerListResponseSchema,
  moveAssignmentBodySchema,
  participationCompletionResponseSchema,
  reassignAssignmentBodySchema,
} from '../dtos/assign.dto';
import {
  assignmentMapper,
  assignmentResponseSchema,
} from '../dtos/assignment.dto';
import { ministryParticipationIdSchema } from '../dtos/participation.dto';
import {
  assignmentParamsSchema,
  shiftIdSchema,
} from '../dtos/scheduling-id.dto';
import type {
  AssertAssignmentScopeInput,
  AssignStaffingControllerDependencies,
} from './assign-staffing-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertPermissionHeld } from '@/modules/core/api/auth/permission-access';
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
import { RefusalError } from '@/shared/api/utils/refusal-error';

const shiftParamsSchema = z.object({ shiftId: shiftIdSchema });
const participationParamsSchema = z.object({
  participationId: ministryParticipationIdSchema,
});

/**
 * Assign routes that staff Shifts, under `/assign`: eligible Volunteers,
 * creating, deleting, moving and reassigning Assignments, and a
 * MinistryParticipation's staffing completion.
 */
export class AssignStaffingController implements FastifyController {
  readonly prefix = '/assign';

  private readonly scheduleBuilderReader: IScheduleBuilderReader;
  private readonly scheduleReadModel: IScheduleReadModel;
  private readonly assignmentManager: IAssignmentManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
  private readonly schedulingAuthority: ISchedulingAuthority;

  constructor({
    scheduleBuilderReader,
    scheduleReadModel,
    assignmentManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    schedulingAuthority,
  }: AssignStaffingControllerDependencies) {
    this.scheduleBuilderReader = scheduleBuilderReader;
    this.scheduleReadModel = scheduleReadModel;
    this.assignmentManager = assignmentManager;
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
      '/shifts/:shiftId/eligible-volunteers',
      {
        schema: {
          params: shiftParamsSchema,
          tags: ['assign'],
          operationId: 'listEligibleVolunteers',
          summary: 'List eligible Volunteers for a Shift',
          description:
            'List the Volunteers eligible to be assigned to a Shift, for the schedule builder.',
          response: {
            200: eligibleVolunteerListResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { shiftId } = request.params;
        await assertShiftScope({
          authorityGuard: this.authorityGuard,
          schedulingAuthority: this.schedulingAuthority,
          request,
          permission: 'scheduling:schedules.view',
          shiftId,
        });

        const volunteers =
          await this.scheduleBuilderReader.listEligibleVolunteers({
            churchId: request.churchId,
            shiftId,
          });
        return reply.send(
          assignMapper.eligibleVolunteerListToResponse(volunteers),
        );
      },
    );

    app.post(
      '/shifts/:shiftId/assignments',
      {
        schema: {
          params: shiftParamsSchema,
          tags: ['assign'],
          operationId: 'createParticipationAssignment',
          summary: 'Assign a Volunteer to a ShiftRequirement',
          description:
            'Assign a Volunteer to a specific Sector and Role need within a Shift.',
          body: createParticipationAssignmentBodySchema,
          response: {
            201: createParticipationAssignmentResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { shiftId } = request.params;
        const body = request.body;
        await assertShiftScope({
          authorityGuard: this.authorityGuard,
          schedulingAuthority: this.schedulingAuthority,
          request,
          permission: 'scheduling:schedules.change',
          shiftId,
        });

        const input = {
          churchId: request.churchId,
          shiftId,
          volunteerId: VolunteerId.from(body.volunteerId),
          actorId: request.userId,
          shiftRequirementId: ShiftRequirementId.from({
            raw: body.shiftRequirementId,
          }),
        };
        const result =
          await this.assignmentManager.createParticipationAssignment(input);
        return reply
          .status(201)
          .send(assignMapper.assignmentResultToResponse(result));
      },
    );

    app.delete(
      '/assignments/:assignmentId',
      {
        schema: {
          params: assignmentParamsSchema,
          tags: ['assign'],
          operationId: 'deleteParticipationAssignment',
          summary: 'Delete an Assignment',
          description:
            'Remove a Volunteer Assignment from its Shift. A cancelled one is kept for history.',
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
        await this.assertAssignmentScope({ request, assignmentId });

        await this.assignmentManager.deleteAssignment({
          assignmentId,
          churchId: request.churchId,
          actorId: request.userId,
        });
        return reply.status(204).send(null);
      },
    );

    app.patch(
      '/assignments/:assignmentId/move',
      {
        schema: {
          params: assignmentParamsSchema,
          tags: ['assign'],
          operationId: 'moveParticipationAssignment',
          summary: 'Move an Assignment to another Sector',
          body: moveAssignmentBodySchema,
          response: {
            200: assignmentResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { assignmentId } = request.params;
        await this.assertAssignmentScope({ request, assignmentId });
        const body = request.body;
        const moved = await this.assignmentManager.moveParticipationAssignment({
          churchId: request.churchId,
          assignmentId,
          shiftRequirementId: ShiftRequirementId.from({
            raw: body.shiftRequirementId,
          }),
          actorId: request.userId,
        });
        return reply.send(assignmentMapper.toResponse(moved));
      },
    );

    app.patch(
      '/assignments/:assignmentId/reassign',
      {
        schema: {
          params: assignmentParamsSchema,
          tags: ['assign'],
          operationId: 'reassignParticipationAssignment',
          summary: 'Reassign an Assignment to another Volunteer',
          description:
            'Replace the Volunteer on an existing Assignment, keeping its Shift and Role.',
          body: reassignAssignmentBodySchema,
          response: {
            200: assignmentResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { assignmentId } = request.params;
        await this.assertAssignmentScope({ request, assignmentId });

        const body = request.body;
        const reassigned =
          await this.assignmentManager.reassignParticipationAssignment({
            churchId: request.churchId,
            assignmentId,
            volunteerId: VolunteerId.from(body.volunteerId),
            actorId: request.userId,
          });
        return reply.send(assignmentMapper.toResponse(reassigned));
      },
    );

    app.get(
      '/participations/:participationId/completion',
      {
        schema: {
          params: participationParamsSchema,
          tags: ['assign'],
          operationId: 'getParticipationCompletion',
          summary: "Get a MinistryParticipation's staffing completion",
          description:
            'Get how fully a MinistryParticipation is staffed against its ShiftRequirements.',
          response: {
            200: participationCompletionResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { participationId } = request.params;
        await assertParticipationScope({
          authorityGuard: this.authorityGuard,
          schedulingAuthority: this.schedulingAuthority,
          request,
          permission: 'scheduling:schedules.view',
          participationId,
        });

        const completion = await this.scheduleReadModel.getCompletion({
          churchId: request.churchId,
          participationId,
        });
        return reply.send(assignMapper.completionToResponse(completion));
      },
    );
  }

  /**
   * `assertShiftScope` for the Assignment's Shift. A missing Assignment, or one
   * with no Shift, is refused as a denied object decision.
   */
  private async assertAssignmentScope({
    request,
    assignmentId,
  }: AssertAssignmentScopeInput): Promise<void> {
    const access = {
      authorityGuard: this.authorityGuard,
      request,
      permission: 'scheduling:schedules.change',
    } as const;
    let shiftId: ShiftId | undefined;
    try {
      const assignment = await this.assignmentManager.getAssignment({
        churchId: request.churchId,
        assignmentId,
      });
      shiftId = assignment.shiftId;
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
    }
    if (!shiftId) {
      await assertPermissionHeld(access);
      throw new RefusalError({ code: 'NOT_FOUND' });
    }
    await assertShiftScope({
      ...access,
      schedulingAuthority: this.schedulingAuthority,
      shiftId,
    });
  }
}
