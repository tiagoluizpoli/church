import { DomainError, NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants, now as nowInstant } from '@lunalabs/time';
import type {
  IAssignmentFactsReader,
  IAssignmentLifecycle,
} from '../domain/contracts/application/assignment-lifecycle';
import type { IScheduleBaseline } from '../domain/contracts/application/schedule-baseline';
import type { ISwapRequestCoverNotices } from '../domain/contracts/application/swap-request-cover-notices';
import type {
  AnswerableSwapRequest,
  AssertClosedInMinistryInput,
  AssertOwnAssignmentInput,
  CoverSwapRequestCommand,
  DbSwapRequestManagerDependencies,
  ISwapRequestManager,
  KeepSwapRequestCommand,
  LoadAnswerableInput,
  MarkSwapRequestCommand,
  RaisedInMinistryInput,
  RaisedSwapRequest,
  RaiseSwapRequestCommand,
  ShiftStartedInput,
  UndoCoverInput,
  UndoSwapRequestCommand,
  UnmarkSwapRequestCommand,
  WithdrawSwapRequestCommand,
} from '../domain/contracts/application/swap-request-manager';
import type { AssignmentRepository } from '../domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '../domain/contracts/infrastructure/assignment-audit.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '../domain/contracts/infrastructure/swap-request.repository';
import type { Assignment } from '../domain/entities/assignment';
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
import type { SchedulingNotificationRequestSchemas } from '../domain/scheduling-notification-kinds';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IChurchRecipients } from '@/modules/core/domain/contracts/application/church-recipients';
import type {
  IUndoWindows,
  UndoWindow,
} from '@/modules/core/domain/contracts/application/undo-window';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import { ModuleLockedError } from '@/modules/core/domain/errors/module-locked';
import { ModuleOffError } from '@/modules/core/domain/errors/module-off';
import { UndoWindowClosedError } from '@/modules/core/domain/errors/undo-window-closed';
import type { SchedulingPermissionQuestion } from '@/modules/scheduling/domain/permissions/scheduling-access';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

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
  private readonly notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  private readonly undoWindows: IUndoWindows;
  private readonly auditRepo: AssignmentAuditRepository;
  private readonly lifecycle: IAssignmentLifecycle;
  private readonly factsReader: IAssignmentFactsReader;
  private readonly coverNotices: ISwapRequestCoverNotices;
  private readonly scheduleBaseline: IScheduleBaseline;
  private readonly cycleRepo: CycleRepository;
  private readonly authorityManager: Pick<
    IAuthorityManager<SchedulingPermissionQuestion>,
    'decidePermission'
  >;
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
    assignmentLifecycle,
    assignmentFactsReader,
    coverNotices,
    scheduleBaseline,
    cycleRepo,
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
    this.lifecycle = assignmentLifecycle;
    this.factsReader = assignmentFactsReader;
    this.coverNotices = coverNotices;
    this.scheduleBaseline = scheduleBaseline;
    this.cycleRepo = cycleRepo;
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
    assignment,
    tx,
  }: AssertOwnAssignmentInput): Promise<VolunteerId> {
    const { volunteerId: ownerVolunteerId } = assignment;
    // A place a deleted account holds is nobody's own.
    if (ownerVolunteerId === null) {
      return this.refuseOthersAssignment({ churchId, userId, assignment, tx });
    }
    const decision = await this.authorityManager.decidePermission({
      churchId,
      userId,
      question: {
        permission: 'scheduling:own-swap-requests.change',
        record: { churchId, volunteerId: ownerVolunteerId },
      },
      scope: 'object',
      tx,
    });
    if (decision.allowed) return ownerVolunteerId;
    // Turned off or locked since the request began: its refusal, not a hidden
    // Assignment.
    if (decision.reason === 'MODULE_OFF') throw new ModuleOffError();
    if (decision.reason === 'MODULE_LOCKED') throw new ModuleLockedError();
    return this.refuseOthersAssignment({ churchId, userId, assignment, tx });
  }

  /**
   * Who may see the Ministry's Swap requests is told the Assignment is not
   * theirs; to anyone else it does not exist (ADR-0009).
   */
  private async refuseOthersAssignment({
    churchId,
    userId,
    assignment,
    tx,
  }: AssertOwnAssignmentInput): Promise<never> {
    const { id, participationId } = assignment;
    const notFound = new NotFoundError(`Assignment not found: ${id}`);
    if (!participationId) throw notFound;
    const { ministryId } = await this.participationRepo.getById({
      churchId,
      participationId,
      tx,
    });
    const decision = await this.authorityManager.decidePermission({
      churchId,
      userId,
      question: {
        permission: 'scheduling:swap-requests.view',
        record: { churchId, ministryId },
      },
      scope: 'object',
      tx,
    });
    throw decision.allowed ? new AssignmentAccessDeniedError() : notFound;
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
      // Its Schedule first, as an Account deletion locks it before the User
      // row: otherwise each waits for the other's row (spec #1545 section 4).
      const { participationId: scheduleId } = await this.assignmentRepo.getById(
        { churchId, assignmentId, tx },
      );
      if (scheduleId) {
        await this.participationRepo.lockById({
          churchId,
          participationId: scheduleId,
          tx,
        });
      }
      const assignment = await this.assignmentRepo.getById({
        churchId,
        assignmentId,
        tx,
        forUpdate: true,
      });
      const { shiftId, participationId } = assignment;
      // Refuses a place a deleted account holds: it is nobody's own.
      const volunteerId = await this.assertOwnAssignment({
        churchId,
        userId,
        assignment,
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
      const requirement = requirements.find(
        ({ id }) => id === assignment.shiftRequirementId,
      );
      if (!requirement) throw new SwapRequestUnpublishedError();
      await this.swapRequestRepo.create({
        swapRequest,
        spot: {
          shiftId,
          roleId: assignment.roleId,
          sectorId: requirement.sectorId,
        },
        tx,
      });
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
            sectorName: requirement.sectorName,
            startsAt: shift.startTime,
            endsAt: shift.endTime,
          },
          note: swapRequest.note,
        },
        named: { requester: userId },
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
      // The Church lock first, as Account deletion takes it: closing writes the
      // caller's User ID, which waits on a deletion's lock on that User. Not
      // the Schedule's: a deletion locks none of a Ministry an Admin isn't in.
      await this.cycleRepo.acquireChurchLock({ churchId, tx });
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
        named: { leader: userId },
        hold: window,
      });
    });
    return window;
  }

  async cover({
    churchId,
    userId,
    ministryId,
    swapRequestId,
    replacementVolunteerId,
    reply,
    placedMessage,
  }: CoverSwapRequestCommand): Promise<UndoWindow> {
    const message = reply?.trim() || undefined;
    const toPlaced = replacementVolunteerId
      ? placedMessage?.trim() || undefined
      : undefined;
    const window = this.undoWindows.start();
    await this.unitOfWork.run(async (tx) => {
      // It may create an Assignment: the Church lock first, as the board's reassign.
      await this.cycleRepo.acquireChurchLock({ churchId, tx });
      const { assignment, participation, shift } = await this.loadAnswerable({
        churchId,
        ministryId,
        swapRequestId,
        tx,
      });
      const locked = await this.participationRepo.lockById({
        churchId,
        participationId: participation.id,
        tx,
      });
      const cover = await this.coverNotices.findOpen({
        churchId,
        assignment,
        tx,
      });
      if (!cover) throw new SwapRequestNotOpenError();
      const { volunteerId: requesterVolunteerId } = assignment;
      // A deleted account's requests go with it, so none is open on its place.
      if (requesterVolunteerId === null) throw new SwapRequestNotOpenError();
      const told = await this.scheduleBaseline.findTold({
        churchId,
        ministryId,
        cycleId: cover.spot.cycleId,
        volunteerId: requesterVolunteerId,
        assignmentId: assignment.id,
        tx,
      });
      let replacement: Assignment | undefined;
      if (replacementVolunteerId) {
        const facts = await this.factsReader.forAssign({
          churchId,
          participation: locked,
          shiftId: shift.id,
          shiftRequirementId: assignment.shiftRequirementId,
          volunteerId: replacementVolunteerId,
          replacingId: assignment.id,
          tx,
        });
        ({ assignment: replacement } = await this.lifecycle.assign({
          churchId,
          participation: locked,
          volunteerId: replacementVolunteerId,
          actorId: userId,
          facts,
          tx,
        }));
      }
      // Conditional on `open`: a concurrent cover, keep or board edit that won is a refusal.
      const closed = await this.swapRequestRepo.closeOpenById({
        churchId,
        swapRequestId,
        status: 'covered',
        closedBy: userId,
        reply: message,
        undo: window,
        cover: {
          placedMessage: toPlaced,
          replacementVolunteerId,
          restore: {
            assignment: {
              participationId: locked.id,
              shiftId: shift.id,
              roleId: assignment.roleId,
              shiftRequirementId: assignment.shiftRequirementId,
              volunteerId: requesterVolunteerId,
              assignedAt: assignment.assignedAt,
              assignedBy: assignment.assignedBy,
            },
            replacementAssignmentId: replacement?.id,
            told,
          },
        },
        tx,
      });
      if (!closed) throw new SwapRequestNotOpenError();
      if (replacement) {
        await this.lifecycle.replace({
          churchId,
          replacedId: assignment.id,
          replacement,
          actorId: userId,
          tx,
        });
      } else {
        await this.lifecycle.remove({
          churchId,
          assignmentId: assignment.id,
          actorId: userId,
          tx,
        });
      }
      await this.coverNotices.send({
        churchId,
        cover,
        actorId: userId,
        after: replacement,
        hold: window,
        message,
        placedMessage: toPlaced,
        tx,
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
      const { coverRestore } = request;
      if (coverRestore) {
        await this.undoCover({
          churchId,
          userId,
          ministryId,
          undoKey,
          request,
          restore: coverRestore,
          tx,
        });
        return;
      }
      // The Church lock before any write, as in `keep`.
      await this.cycleRepo.acquireChurchLock({ churchId, tx });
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
        // A Shift that started inside the window is closed to the board, as keep and cover read it.
        (await this.shiftStarted({
          churchId,
          shiftId: assignment.shiftId,
          tx,
        })) ||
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

  /** Puts the board, the request and both baselines back as they were before the cover. */
  private async undoCover({
    churchId,
    userId,
    ministryId,
    undoKey,
    request,
    restore,
    tx,
  }: UndoCoverInput): Promise<void> {
    const { assignment: original, replacementAssignmentId, told } = restore;
    // It recreates an Assignment: the same locks, in the same order, as the cover.
    await this.cycleRepo.acquireChurchLock({ churchId, tx });
    const participation = await this.participationRepo.lockById({
      churchId,
      participationId: original.participationId,
      tx,
    });
    // Concealed: another Ministry's request reads as missing.
    if (participation.ministryId !== ministryId) {
      throw new NotFoundError('Swap request not found');
    }
    const { undoWindow, closedBy } = request;
    if (!undoWindow || undoWindow.undoKey !== undoKey) {
      throw new UndoWindowClosedError();
    }
    if (closedBy !== userId) throw new SwapRequestUndoForbiddenError();
    const find = (assignmentId: Assignment['id']) =>
      this.assignmentRepo
        .getById({ churchId, assignmentId, tx })
        .catch((error: unknown) => {
          if (error instanceof NotFoundError) return null;
          throw error;
        });
    const replacement = replacementAssignmentId
      ? await find(replacementAssignmentId)
      : null;
    const spotKept =
      (await find(request.assignmentId)) === null &&
      (!replacementAssignmentId ||
        (replacement !== null &&
          replacement.status === 'pending' &&
          replacement.shiftRequirementId === original.shiftRequirementId &&
          (await this.swapRequestRepo.findOpenByAssignment({
            churchId,
            assignmentId: replacement.id,
            tx,
          })) === null));
    if (!spotKept) throw new SwapRequestChangedError();
    // The board's rules again: the spot's room, the requester's other Shifts, membership and Role.
    const facts = await this.factsReader.forAssign({
      churchId,
      participation,
      shiftId: original.shiftId,
      shiftRequirementId: original.shiftRequirementId,
      volunteerId: original.volunteerId,
      replacingId: replacement?.id,
      tx,
    });
    try {
      this.lifecycle.admit({
        check: 'manual',
        eligibility: facts.eligibility,
        notOnShift: () => new SwapRequestChangedError(),
      });
    } catch (error) {
      if (error instanceof DomainError) throw new SwapRequestChangedError();
      throw error;
    }
    // Conditional on the key: a concurrent undo that won is a refusal.
    const reopened = await this.swapRequestRepo.reopenUndone({
      churchId,
      swapRequestId: request.id,
      undoKey,
      tx,
    });
    if (!reopened) throw new UndoWindowClosedError();
    if (replacement) {
      await this.auditRepo.create({
        churchId,
        input: {
          assignmentId: replacement.id,
          actorId: userId,
          action: 'deleted',
          correlationId: undoKey,
        },
        tx,
      });
      await this.assignmentRepo.deleteById({
        churchId,
        assignmentId: replacement.id,
        tx,
      });
    }
    await this.assignmentRepo.create({
      churchId,
      input: {
        id: request.assignmentId,
        participationId: original.participationId,
        shiftId: original.shiftId,
        volunteerId: original.volunteerId,
        shiftRequirementId: original.shiftRequirementId,
        status: 'pending',
        assignedAt: original.assignedAt,
        assignedBy: original.assignedBy,
      },
      tx,
    });
    await this.auditRepo.create({
      churchId,
      input: {
        assignmentId: request.assignmentId,
        actorId: userId,
        action: 'created',
        correlationId: undoKey,
      },
      tx,
    });
    const { cycleId } = await this.eventRepo.getById({
      churchId,
      eventId: participation.eventId,
      tx,
    });
    const schedule = { churchId, ministryId, cycleId, tx };
    if (told) {
      await this.scheduleBaseline.recordTold({
        ...schedule,
        volunteerId: original.volunteerId,
        told,
      });
    }
    // A replacement whose Person deleted their account has nobody to tell.
    if (replacement?.volunteerId) {
      await this.scheduleBaseline.recordTold({
        ...schedule,
        volunteerId: replacement.volunteerId,
        removedAssignmentId: replacement.id,
      });
    }
    await this.undoWindows.cancel({ tx, window: undoWindow });
  }

  async mark({
    churchId,
    userId,
    ministryId,
    swapRequestId,
    shared,
  }: MarkSwapRequestCommand): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      // The Church lock first, as in `keep`.
      await this.cycleRepo.acquireChurchLock({ churchId, tx });
      await this.loadAnswerable({ churchId, ministryId, swapRequestId, tx });
      const marked = await this.swapRequestRepo.setMarkIfOpen({
        churchId,
        swapRequestId,
        userId,
        shared,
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
  }: UnmarkSwapRequestCommand): Promise<void> {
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

  private async shiftStarted({
    churchId,
    shiftId,
    tx,
  }: ShiftStartedInput): Promise<boolean> {
    if (!shiftId) return false;
    const { startTime } = await this.shiftRepo.getById({
      churchId,
      shiftId,
      tx,
    });
    return isSwapRequestExpired({
      status: 'open',
      shiftStart: startTime,
      at: nowInstant(),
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
      assignment,
    });
    await this.unitOfWork.run(async (tx) => {
      // Its Schedule first, as `raise` takes it: closing writes their User ID,
      // which waits on an Account deletion's lock on that User.
      const { participationId } = assignment;
      if (participationId) {
        await this.participationRepo.lockById({
          churchId,
          participationId,
          tx,
        });
      }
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
