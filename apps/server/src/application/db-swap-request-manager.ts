import { NotFoundError } from '@church/core';
import { compareInstants, now as nowInstant } from '@church/time';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type { IChurchRecipients } from '../domain/contracts/application/church-recipients';
import type {
  AnswerableSwapRequest,
  AssertClosedInMinistryInput,
  AssertOwnAssignmentInput,
  DbSwapRequestManagerDependencies,
  ISwapRequestManager,
  KeepSwapRequestCommand,
  LoadAnswerableInput,
  MarkSwapRequestCommand,
  RaisedInMinistryInput,
  RaisedSwapRequest,
  RaiseSwapRequestCommand,
  UndoSwapRequestCommand,
  WithdrawSwapRequestCommand,
} from '../domain/contracts/application/swap-request-manager';
import type {
  IUndoWindows,
  UndoWindow,
} from '../domain/contracts/application/undo-window';
import type { AssignmentRepository } from '../domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '../domain/contracts/infrastructure/assignment-audit.repository';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { EventRepository } from '../domain/contracts/infrastructure/event.repository';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '../domain/contracts/infrastructure/swap-request.repository';
import type { UnitOfWork } from '../domain/contracts/infrastructure/unit-of-work';
import type { VolunteerRepository } from '../domain/contracts/infrastructure/volunteer.repository';
import {
  isSwapRequestExpired,
  SwapRequest,
} from '../domain/entities/swap-request';
import { AssignmentAccessDeniedError } from '../domain/errors/assignment-access-denied';
import {
  SwapRequestAlreadyOpenError,
  SwapRequestChangedError,
  SwapRequestNotOpenError,
  SwapRequestShiftStartedError,
  SwapRequestUndoForbiddenError,
  SwapRequestUnpublishedError,
} from '../domain/errors/swap-request';
import { UndoWindowClosedError } from '../domain/errors/undo-window-closed';

export class DbSwapRequestManager implements ISwapRequestManager {
  private readonly swapRequestRepo: SwapRequestRepository;
  private readonly assignmentRepo: AssignmentRepository;
  private readonly participationRepo: MinistryParticipationRepository;
  private readonly shiftRepo: ShiftRepository;
  private readonly eventRepo: EventRepository;
  private readonly ministryRepo: MinistryRepository;
  private readonly roleRepo: RoleRepository;
  private readonly churchRepo: ChurchRepository;
  private readonly volunteerRepo: VolunteerRepository;
  private readonly recipients: IChurchRecipients;
  private readonly notifications: IChurchNotifications;
  private readonly undoWindows: IUndoWindows;
  private readonly auditRepo: AssignmentAuditRepository;
  private readonly authorityManager: Pick<IAuthorityManager, 'decideAuthority'>;
  private readonly unitOfWork: UnitOfWork;
  private readonly noteMinLength: number;
  private readonly noteMaxLength: number;

  constructor({
    swapRequestRepo,
    assignmentRepo,
    participationRepo,
    shiftRepo,
    eventRepo,
    ministryRepo,
    roleRepo,
    churchRepo,
    volunteerRepo,
    recipients,
    notifications,
    undoWindows,
    auditRepo,
    authorityManager,
    unitOfWork,
    config,
  }: DbSwapRequestManagerDependencies) {
    this.swapRequestRepo = swapRequestRepo;
    this.assignmentRepo = assignmentRepo;
    this.participationRepo = participationRepo;
    this.shiftRepo = shiftRepo;
    this.eventRepo = eventRepo;
    this.ministryRepo = ministryRepo;
    this.roleRepo = roleRepo;
    this.churchRepo = churchRepo;
    this.volunteerRepo = volunteerRepo;
    this.recipients = recipients;
    this.notifications = notifications;
    this.undoWindows = undoWindows;
    this.auditRepo = auditRepo;
    this.authorityManager = authorityManager;
    this.unitOfWork = unitOfWork;
    const { noteMinLength, noteMaxLength } = config.swapRequest;
    this.noteMinLength = noteMinLength;
    this.noteMaxLength = noteMaxLength;
  }

  /** Self-service only (ADR-0009): the caller must be the Assignment's own Volunteer. */
  private async assertOwnAssignment({
    churchId,
    userId,
    ownerVolunteerId,
    tx,
  }: AssertOwnAssignmentInput): Promise<void> {
    const decision = await this.authorityManager.decideAuthority({
      churchId,
      userId,
      action: 'participate',
      resource: { type: 'church', churchId, ownerVolunteerId },
      scope: 'object',
      tx,
    });
    if (!decision.allowed) throw new AssignmentAccessDeniedError();
  }

  async raise({
    churchId,
    userId,
    assignmentId,
    note,
  }: RaiseSwapRequestCommand): Promise<RaisedSwapRequest> {
    const swapRequest = SwapRequest.raise({
      churchId,
      assignmentId,
      note,
      raisedBy: userId,
      noteMinLength: this.noteMinLength,
      noteMaxLength: this.noteMaxLength,
    });
    // One transaction: the Assignment row stays locked from its validation to the
    // insert, so a concurrent removal waits and the raise then reads it as gone.
    await this.unitOfWork.run(async (tx) => {
      const assignment = await this.assignmentRepo.getById({
        churchId,
        assignmentId,
        tx,
        forUpdate: true,
      });
      const { volunteerId, shiftId, participationId } = assignment;
      await this.assertOwnAssignment({
        churchId,
        userId,
        ownerVolunteerId: volunteerId,
        tx,
      });
      const published = assignment.status === 'pending';
      if (!published || !shiftId || !participationId) {
        throw new SwapRequestUnpublishedError();
      }
      const participation = await this.participationRepo.getById({
        churchId,
        participationId,
        tx,
      });
      if (participation.state !== 'published') {
        throw new SwapRequestUnpublishedError();
      }
      // The Shift's own start, not the Event's (ADR-0003).
      const shift = await this.shiftRepo.getById({ churchId, shiftId, tx });
      if (
        compareInstants({ left: shift.startTime, right: nowInstant() }) <= 0
      ) {
        throw new SwapRequestShiftStartedError();
      }
      // Display facts for the N7 alert, frozen into the outbox rows.
      const { ministryId, eventId } = participation;
      const [event, ministry, church, people, roles, requirements] =
        await Promise.all([
          this.eventRepo.getById({ churchId, eventId, tx }),
          this.ministryRepo.getById({ churchId, id: ministryId, tx }),
          this.churchRepo.getById({ id: churchId, tx }),
          this.volunteerRepo.listByIds({ churchId, ids: [volunteerId], tx }),
          this.roleRepo.listByMinistry({ churchId, ministryId, tx }),
          this.shiftRepo.listRequirementsByParticipation({
            churchId,
            participationId,
            tx,
          }),
        ]);
      const open = await this.swapRequestRepo.findOpenByAssignment({
        churchId,
        assignmentId,
        tx,
      });
      if (open) throw new SwapRequestAlreadyOpenError();
      await this.swapRequestRepo.create({ swapRequest, tx });
      const to = await this.recipients.ministryLeadersOrAdmins({
        tx,
        churchId,
        ministryId,
      });
      await this.notifications.enqueue({
        tx,
        kind: 'swap_request',
        to,
        data: {
          swapRequestId: swapRequest.id,
          cycleId: event.cycleId,
          ministryId,
          ministryName: ministry.name,
          churchName: church.name,
          churchTimezone: church.timezone,
          volunteerName: people[0]?.name ?? '',
          shift: {
            eventTitle: event.title,
            roleName:
              roles.find((role) => role.id === assignment.roleId)?.name ?? '',
            sectorName:
              requirements.find(
                (requirement) =>
                  requirement.id === assignment.shiftRequirementId,
              )?.sectorName ?? '',
            startsAt: shift.startTime,
            endsAt: shift.endTime,
          },
          note: swapRequest.note,
        },
      });
    });
    return {
      id: swapRequest.id,
      assignmentId,
      status: swapRequest.status,
      note: swapRequest.note,
      raisedAt: swapRequest.raisedAt,
    };
  }

  /**
   * The Assignment is gone, so Ministry ownership is proven by the raiser's membership;
   * unprovable or still-open reads as missing (concealment), a closed one as not open.
   */
  private async assertClosedInMinistry({
    churchId,
    ministryId,
    swapRequestId,
    raisedBy,
    tx,
  }: AssertClosedInMinistryInput): Promise<never> {
    const member = await this.raisedInMinistry({
      churchId,
      ministryId,
      raisedBy,
      tx,
    });
    // Re-read: the Assignment vanished with a committed cover close.
    const current = await this.swapRequestRepo.findById({
      churchId,
      swapRequestId,
      tx,
    });
    if (member && current && current.status !== 'open') {
      throw new SwapRequestNotOpenError();
    }
    throw new NotFoundError('Swap request not found');
  }

  /** Proves a request's Ministry by its raiser's membership, for when its Assignment is gone. */
  private async raisedInMinistry({
    churchId,
    ministryId,
    raisedBy,
    tx,
  }: RaisedInMinistryInput): Promise<boolean> {
    const raiser = await this.volunteerRepo.findByUserId({
      churchId,
      userId: raisedBy,
      tx,
    });
    return Boolean(
      raiser &&
        (await this.volunteerRepo.hasMembershipInMinistry({
          churchId,
          volunteerId: raiser.id,
          ministryId,
          tx,
        })),
    );
  }

  async keep({
    churchId,
    userId,
    ministryId,
    swapRequestId,
    reply,
  }: KeepSwapRequestCommand): Promise<UndoWindow> {
    const trimmed = reply?.trim() || undefined;
    const window = this.undoWindows.start();
    await this.unitOfWork.run(async (tx) => {
      const { request, assignment, participation, shift } =
        await this.loadAnswerable({ churchId, ministryId, swapRequestId, tx });
      const participationId = participation.id;
      // Conditional on `open`: a concurrent keep or covered close that won is a refusal.
      const closed = await this.swapRequestRepo.closeOpenById({
        churchId,
        swapRequestId,
        status: 'kept',
        closedBy: userId,
        reply: trimmed,
        undo: window,
        tx,
      });
      if (!closed) throw new SwapRequestNotOpenError();
      const { eventId } = participation;
      const [event, ministry, church, leaderName, roles, requirements] =
        await Promise.all([
          this.eventRepo.getById({ churchId, eventId, tx }),
          this.ministryRepo.getById({ churchId, id: ministryId, tx }),
          this.churchRepo.getById({ id: churchId, tx }),
          this.churchRepo.findUserName({ userId, tx }),
          this.roleRepo.listByMinistry({ churchId, ministryId, tx }),
          this.shiftRepo.listRequirementsByParticipation({
            churchId,
            participationId,
            tx,
          }),
        ]);
      await this.notifications.enqueue({
        tx,
        kind: 'swap_request_answered',
        to: [{ userId: request.raisedBy, churchId }],
        data: {
          assignmentId: request.assignmentId,
          ministryId,
          ministryName: ministry.name,
          churchName: church.name,
          churchTimezone: church.timezone,
          leaderName: leaderName ?? '',
          shift: {
            eventTitle: event.title,
            roleName:
              roles.find((role) => role.id === assignment.roleId)?.name ?? '',
            sectorName:
              requirements.find(
                (requirement) =>
                  requirement.id === assignment.shiftRequirementId,
              )?.sectorName ?? '',
            startsAt: shift.startTime,
            endsAt: shift.endTime,
          },
          reply: trimmed,
        },
        hold: window,
      });
    });
    return window;
  }

  async undo({
    churchId,
    userId,
    ministryId,
    swapRequestId,
    undoKey,
  }: UndoSwapRequestCommand): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      const request = await this.swapRequestRepo.findById({
        churchId,
        swapRequestId,
        tx,
      });
      if (!request) throw new NotFoundError('Swap request not found');
      const { assignmentId, raisedBy, closedBy, closedAt, undoWindow } =
        request;
      const assignment = await this.assignmentRepo
        .getById({ churchId, assignmentId, tx })
        .catch((error: unknown) => {
          if (error instanceof NotFoundError) return null;
          throw error;
        });
      // Concealed: another Ministry's request reads as missing.
      const participationId = assignment?.participationId;
      const inMinistry = !assignment
        ? await this.raisedInMinistry({ churchId, ministryId, raisedBy, tx })
        : participationId !== undefined &&
          (
            await this.participationRepo.getById({
              churchId,
              participationId,
              tx,
            })
          ).ministryId === ministryId;
      if (!inMinistry) throw new NotFoundError('Swap request not found');
      if (!undoWindow || undoWindow.undoKey !== undoKey || !closedAt) {
        throw new UndoWindowClosedError();
      }
      if (closedBy !== userId) throw new SwapRequestUndoForbiddenError();
      const changed =
        !assignment ||
        assignment.status === 'cancelled' ||
        (await this.swapRequestRepo.findOpenByAssignment({
          churchId,
          assignmentId,
          tx,
        })) !== null ||
        (await this.auditRepo.hasEntrySince({
          churchId,
          assignmentId,
          since: closedAt,
          tx,
        }));
      if (changed) throw new SwapRequestChangedError();
      // Conditional on the key: a concurrent undo that won is a refusal.
      const reopened = await this.swapRequestRepo.reopenUndone({
        churchId,
        swapRequestId,
        undoKey,
        tx,
      });
      if (!reopened) throw new UndoWindowClosedError();
      await this.undoWindows.cancel({ tx, window: undoWindow });
      await this.auditRepo.create({
        churchId,
        input: {
          assignmentId,
          actorId: userId,
          action: 'updated',
          correlationId: undoKey,
        },
        tx,
      });
    });
  }

  async mark({
    churchId,
    userId,
    ministryId,
    swapRequestId,
  }: MarkSwapRequestCommand): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      await this.loadAnswerable({ churchId, ministryId, swapRequestId, tx });
      const marked = await this.swapRequestRepo.setMarkIfOpen({
        churchId,
        swapRequestId,
        userId,
        tx,
      });
      if (!marked) throw new SwapRequestNotOpenError();
    });
  }

  async unmark({
    churchId,
    userId,
    ministryId,
    swapRequestId,
  }: MarkSwapRequestCommand): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      await this.loadAnswerable({ churchId, ministryId, swapRequestId, tx });
      const open = await this.swapRequestRepo.clearOwnMarkIfOpen({
        churchId,
        swapRequestId,
        userId,
        tx,
      });
      if (!open) throw new SwapRequestNotOpenError();
    });
  }

  /** The Ministry's request, still open and not started; 404 outside the Ministry, 409 once closed. */
  private async loadAnswerable({
    churchId,
    ministryId,
    swapRequestId,
    tx,
  }: LoadAnswerableInput): Promise<AnswerableSwapRequest> {
    const request = await this.swapRequestRepo.findById({
      churchId,
      swapRequestId,
      tx,
    });
    if (!request) throw new NotFoundError('Swap request not found');
    const assignment = await this.assignmentRepo
      .getById({ churchId, assignmentId: request.assignmentId, tx })
      .catch((error: unknown) => {
        if (error instanceof NotFoundError) return null;
        throw error;
      });
    // A cover removes the Assignment; its closed request still answers 409 to the Ministry's leader.
    if (!assignment) {
      return this.assertClosedInMinistry({
        churchId,
        ministryId,
        swapRequestId,
        raisedBy: request.raisedBy,
        tx,
      });
    }
    const { shiftId, participationId } = assignment;
    if (!shiftId || !participationId) {
      throw new NotFoundError('Swap request not found');
    }
    const participation = await this.participationRepo.getById({
      churchId,
      participationId,
      tx,
    });
    // Concealed: another Ministry's request reads as missing.
    if (participation.ministryId !== ministryId) {
      throw new NotFoundError('Swap request not found');
    }
    const shift = await this.shiftRepo.getById({ churchId, shiftId, tx });
    // Derived expiry: a request still `open` once its Shift has started is not answerable.
    if (
      request.status !== 'open' ||
      isSwapRequestExpired({
        status: request.status,
        shiftStart: shift.startTime,
        at: nowInstant(),
      })
    ) {
      throw new SwapRequestNotOpenError();
    }
    return { request, assignment, participation, shift };
  }

  async withdraw({
    churchId,
    userId,
    assignmentId,
  }: WithdrawSwapRequestCommand): Promise<void> {
    const assignment = await this.assignmentRepo.getById({
      churchId,
      assignmentId,
    });
    await this.assertOwnAssignment({
      churchId,
      userId,
      ownerVolunteerId: assignment.volunteerId,
    });
    await this.unitOfWork.run(async (tx) => {
      const open = await this.swapRequestRepo.findOpenByAssignment({
        churchId,
        assignmentId,
        tx,
      });
      if (!open) throw new SwapRequestNotOpenError();
      if (assignment.shiftId) {
        const shift = await this.shiftRepo.getById({
          churchId,
          shiftId: assignment.shiftId,
          tx,
        });
        if (
          isSwapRequestExpired({
            status: open.status,
            shiftStart: shift.startTime,
            at: nowInstant(),
          })
        ) {
          throw new SwapRequestNotOpenError();
        }
      }
      // Conditional on `open`: a request closed since the read above is a refusal.
      const closed = await this.swapRequestRepo.closeOpenByAssignment({
        churchId,
        assignmentId,
        status: 'withdrawn',
        closedBy: userId,
        tx,
      });
      if (!closed) throw new SwapRequestNotOpenError();
    });
  }
}
