import { HardConstraintError } from '../domain/conflict/errors/hard-constraint-error';
import type {
  IAssignmentFactsReader,
  IAssignmentLifecycle,
} from '../domain/contracts/application/assignment-lifecycle';
import type {
  CreateParticipationAssignmentInput,
  CreateParticipationAssignmentResult,
  CreateParticipationAssignmentTransactionInput,
  DbAssignmentManagerDependencies,
  DeleteAssignmentInput,
  GetAssignmentInput,
  IAssignmentManager,
  ListCycleAuditLogInput,
  MoveParticipationAssignmentInput,
  ReassignParticipationAssignmentInput,
} from '../domain/contracts/application/assignment-manager';
import type { ISchedulePublishedNotices } from '../domain/contracts/application/schedule-published-notices';
import type { ISwapRequestCoverNotices } from '../domain/contracts/application/swap-request-cover-notices';
import type { AssignmentRepository } from '../domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '../domain/contracts/infrastructure/assignment-audit.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type { Assignment } from '../domain/entities/assignment';
import type { AssignmentAudit } from '../domain/entities/assignment-audit';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbAssignmentManager implements IAssignmentManager {
  private readonly assignmentRepo: AssignmentRepository;
  private readonly auditRepo: AssignmentAuditRepository;
  private readonly shiftRepository: ShiftRepository;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly cycleRepository: CycleRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly lifecycle: IAssignmentLifecycle;
  private readonly factsReader: IAssignmentFactsReader;
  private readonly coverNotices: ISwapRequestCoverNotices;
  private readonly publishedNotices: ISchedulePublishedNotices;

  constructor({
    assignmentRepo,
    auditRepo,
    shiftRepository,
    participationRepository,
    cycleRepository,
    assignmentLifecycle,
    assignmentFactsReader,
    swapRequestCoverNotices,
    schedulePublishedNotices,
    unitOfWork,
  }: DbAssignmentManagerDependencies) {
    this.assignmentRepo = assignmentRepo;
    this.auditRepo = auditRepo;
    this.shiftRepository = shiftRepository;
    this.participationRepository = participationRepository;
    this.cycleRepository = cycleRepository;
    this.unitOfWork = unitOfWork;
    this.lifecycle = assignmentLifecycle;
    this.factsReader = assignmentFactsReader;
    this.coverNotices = swapRequestCoverNotices;
    this.publishedNotices = schedulePublishedNotices;
  }

  async getAssignment(input: GetAssignmentInput): Promise<Assignment> {
    return this.assignmentRepo.getById({
      churchId: input.churchId,
      assignmentId: input.assignmentId,
    });
  }

  async createParticipationAssignment(
    input: CreateParticipationAssignmentInput,
  ): Promise<CreateParticipationAssignmentResult> {
    return this.unitOfWork.run(async (tx) => {
      // Overlap is checked against Shift bounds an Event move rewrites, so
      // creation shares move confirmation's Church lock, taken before any
      // Participation lock (every holder of both takes the Church lock first).
      await this.cycleRepository.acquireChurchLock({
        churchId: input.churchId,
        tx,
      });
      // Read unlocked only to name the Participation row. Saves and Publish
      // take the same lock before reading the committed Shift graph.
      const { participationId } = await this.shiftRepository.getById({
        churchId: input.churchId,
        shiftId: input.shiftId,
        tx,
      });
      const participation = await this.participationRepository.lockById({
        churchId: input.churchId,
        participationId,
        tx,
      });
      const created = await this.createParticipationAssignmentInTransaction({
        input,
        tx,
        participation,
      });
      await this.publishedNotices.sendFirstAssignment({
        churchId: input.churchId,
        participation,
        volunteerId: input.volunteerId,
        tx,
      });
      return created;
    });
  }

  async deleteAssignment(input: DeleteAssignmentInput): Promise<void> {
    const { assignmentId, churchId, actorId } = input;
    await this.unitOfWork.run(async (tx) => {
      const assignment = await this.assignmentRepo.getById({
        churchId,
        assignmentId,
        tx,
      });
      if (!assignment.shiftId || !assignment.participationId)
        throw new Error('Assignment is missing a schedule reference');
      await this.participationRepository.lockById({
        churchId,
        participationId: assignment.participationId,
        tx,
      });
      // A cancelled Assignment is kept for history: never hard-deleted.
      const locked = await this.assignmentRepo.getById({
        churchId,
        assignmentId,
        tx,
      });
      if (locked.status === 'cancelled') {
        throw new IllegalStateTransitionError({
          from: 'cancelled',
          to: 'deleted',
        });
      }
      const shift = await this.shiftRepository.getById({
        churchId,
        shiftId: assignment.shiftId,
        tx,
      });
      this.lifecycle.assertNotStarted({ shift });
      const cover = await this.coverNotices.findOpen({
        churchId,
        assignment,
        tx,
      });
      await this.lifecycle.remove({ churchId, assignmentId, actorId, tx });
      if (cover) await this.coverNotices.send({ churchId, cover, actorId, tx });
    });
  }

  async reassignParticipationAssignment(
    input: ReassignParticipationAssignmentInput,
  ): Promise<CreateParticipationAssignmentResult> {
    const result = await this.unitOfWork.run(
      async (tx): Promise<CreateParticipationAssignmentResult> => {
        // Creates an Assignment: the same Church lock as creation.
        await this.cycleRepository.acquireChurchLock({
          churchId: input.churchId,
          tx,
        });
        const initial = await this.assignmentRepo.getById({
          churchId: input.churchId,
          assignmentId: input.assignmentId,
          tx,
        });
        if (!initial.participationId)
          throw new Error('Assignment is missing a participation reference');
        const participation = await this.participationRepository.lockById({
          churchId: input.churchId,
          participationId: initial.participationId,
          tx,
        });
        // A move may have committed while this call waited for the lock.
        const currentAssignment = await this.assignmentRepo.getById({
          churchId: input.churchId,
          assignmentId: input.assignmentId,
          tx,
        });
        if (!currentAssignment.shiftId)
          throw new Error('Assignment is missing a shift reference');
        const nextAssignmentResult =
          await this.createParticipationAssignmentInTransaction({
            input: {
              churchId: input.churchId,
              shiftId: currentAssignment.shiftId,
              volunteerId: input.volunteerId,
              shiftRequirementId: currentAssignment.shiftRequirementId,
              actorId: input.actorId,
            },
            tx,
            participation,
            replacingId: currentAssignment.id,
          });
        if (!nextAssignmentResult.assignment.participationId) {
          throw new Error('Assignment is missing a participation reference');
        }

        const cover = await this.coverNotices.findOpen({
          churchId: input.churchId,
          assignment: currentAssignment,
          tx,
        });
        await this.lifecycle.replace({
          churchId: input.churchId,
          replacedId: currentAssignment.id,
          replacement: nextAssignmentResult.assignment,
          actorId: input.actorId,
          tx,
        });
        // A cover tells the new person through its own Notification instead.
        if (cover)
          await this.coverNotices.send({
            churchId: input.churchId,
            cover,
            actorId: input.actorId,
            after: nextAssignmentResult.assignment,
            tx,
          });
        else
          await this.publishedNotices.sendFirstAssignment({
            churchId: input.churchId,
            participation,
            volunteerId: input.volunteerId,
            tx,
          });

        return nextAssignmentResult;
      },
    );

    if (!result.assignment.participationId) {
      throw new Error('Assignment is missing a participation reference');
    }

    return result;
  }

  async moveParticipationAssignment(
    input: MoveParticipationAssignmentInput,
  ): Promise<CreateParticipationAssignmentResult> {
    return this.unitOfWork.run(async (tx) => {
      const initial = await this.assignmentRepo.getById({
        churchId: input.churchId,
        assignmentId: input.assignmentId,
        tx,
      });
      if (!initial.participationId || !initial.shiftId)
        throw new Error('Assignment is missing its schedule reference');
      await this.participationRepository.lockById({
        churchId: input.churchId,
        participationId: initial.participationId,
        tx,
      });
      const current = await this.assignmentRepo.getById({
        churchId: input.churchId,
        assignmentId: input.assignmentId,
        tx,
      });
      const { eligibility, wrapUp } = await this.factsReader.forMove({
        churchId: input.churchId,
        current,
        shiftRequirementId: input.shiftRequirementId,
        tx,
      });
      this.lifecycle.admit({
        check: 'move',
        eligibility,
        notOnShift: () =>
          new HardConstraintError({
            reason: 'INVALID_MOVE_TARGET',
            message: 'Move target must have the same shift and role',
          }),
      });
      const target = eligibility.requirement;
      if (!target) throw new Error('Move target was admitted without a need');
      const cover = await this.coverNotices.findOpen({
        churchId: input.churchId,
        assignment: current,
        tx,
      });
      const moved = await this.lifecycle.move({
        churchId: input.churchId,
        assignmentId: current.id,
        shiftRequirementId: target.id,
        actorId: input.actorId,
        wrapUp,
        tx,
      });
      if (cover)
        await this.coverNotices.send({
          churchId: input.churchId,
          cover,
          actorId: input.actorId,
          after: moved.assignment,
          tx,
        });
      return moved;
    });
  }

  async listAuditLogForCycle(
    input: ListCycleAuditLogInput,
  ): Promise<AssignmentAudit[]> {
    await this.cycleRepository.getById({
      churchId: input.churchId,
      cycleId: input.cycleId,
    });
    return this.auditRepo.listByCycle({
      churchId: input.churchId,
      cycleId: input.cycleId,
      ministryId: input.ministryId,
    });
  }

  private async createParticipationAssignmentInTransaction({
    input,
    tx,
    participation,
    replacingId,
  }: CreateParticipationAssignmentTransactionInput): Promise<CreateParticipationAssignmentResult> {
    const facts = await this.factsReader.forAssign({
      churchId: input.churchId,
      participation,
      shiftId: input.shiftId,
      shiftRequirementId: input.shiftRequirementId,
      volunteerId: input.volunteerId,
      replacingId,
      tx,
    });
    return this.lifecycle.assign({
      churchId: input.churchId,
      participation,
      volunteerId: input.volunteerId,
      actorId: input.actorId,
      facts,
      tx,
    });
  }
}
