import type { DomainError } from '@lunalabs/building-blocks';
import { toDate } from '@lunalabs/time';
import type { IAssignmentLifecycle } from '../domain/contracts/application/assignment-lifecycle';
import type {
  EnqueueEventAddedInput,
  EnqueueEventCancelledInput,
  EnqueueEventMovedInput,
  SchedulingCalendarChangeDependencies,
  WithdrawClashesInput,
} from '../domain/contracts/application/scheduling-calendar-change';
import type {
  IUsualSetupStaffingSeeder,
  SeedStaffingInput,
} from '../domain/contracts/application/usual-setup-staffing-seeder';
import type { AssignmentRepository } from '../domain/contracts/infrastructure/assignment.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type { UnavailableShiftRepository } from '../domain/contracts/infrastructure/unavailable-shift.repository';
import { DraftStaffingReconciliationRequiredError } from '../domain/errors/draft-staffing-reconciliation-required';
import { SCHEDULING_MODULE } from '../domain/scheduling-module';
import type { SchedulingNotificationRequestSchemas } from '../domain/scheduling-notification-kinds';
import { summarizeCancellationImpact } from '../domain/services/scheduling/event-cancellation-staffing';
import type { CancellationScopeAssignment } from '../domain/services/scheduling/event-cancellation-staffing.types';
import {
  assertNoStaffedDrop,
  findEditClashes,
  proposeShiftBounds,
} from '../domain/services/scheduling/event-edit-staffing';
import { findMoveClashes } from '../domain/services/scheduling/event-move-staffing';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type {
  CycleOpenInput,
  EventAddedInput,
  EventCancellationAnswer,
  EventCancellationInput,
  EventChangeLockInput,
  EventEditAnswer,
  EventEditInput,
  EventMoveAnswer,
  EventMoveInput,
  EventTimeBlockAddedInput,
  ICalendarChange,
} from '@/modules/core/domain/contracts/application/calendar-change';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IChurchRecipients } from '@/modules/core/domain/contracts/application/church-recipients';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import { ModuleLockedError } from '@/modules/core/domain/errors/module-locked';

/** Scheduling's answer to calendar changes: its staffing and notices. */
export class SchedulingCalendarChange implements ICalendarChange {
  readonly module = SCHEDULING_MODULE;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  private readonly staffingSeeder: IUsualSetupStaffingSeeder;
  private readonly volunteerRepository: VolunteerRepository;
  private readonly notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  private readonly shiftRepository: ShiftRepository;
  private readonly churchRepository: ChurchRepository;
  private readonly recipients: IChurchRecipients;
  private readonly assignmentRepository: AssignmentRepository;
  private readonly unavailableShiftRepository: UnavailableShiftRepository;
  private readonly assignmentLifecycle: IAssignmentLifecycle;
  private readonly churchModuleRepository: ChurchModuleRepository;

  constructor({
    participationRepository,
    ministrySchedulingSettingsRepository,
    staffingSeeder,
    volunteerRepository,
    notifications,
    shiftRepository,
    churchRepository,
    recipients,
    assignmentRepository,
    unavailableShiftRepository,
    assignmentLifecycle,
    churchModuleRepository,
  }: SchedulingCalendarChangeDependencies) {
    this.participationRepository = participationRepository;
    this.ministrySchedulingSettingsRepository =
      ministrySchedulingSettingsRepository;
    this.staffingSeeder = staffingSeeder;
    this.volunteerRepository = volunteerRepository;
    this.notifications = notifications;
    this.shiftRepository = shiftRepository;
    this.churchRepository = churchRepository;
    this.recipients = recipients;
    this.assignmentRepository = assignmentRepository;
    this.unavailableShiftRepository = unavailableShiftRepository;
    this.assignmentLifecycle = assignmentLifecycle;
    this.churchModuleRepository = churchModuleRepository;
  }

  /**
   * Under the Lock nothing new is started (spec #1552): read here, inside
   * Open's transaction, because the input carries no Module state. Open's
   * advisory lock does not exclude the Lock's Church row lock, so an Open
   * already past this guard finishes. With Scheduling off, it opens.
   * No staffing row records its origin, so none can be proven provisional:
   * a Draft that already holds any is refused untouched.
   */
  async guardOpen({
    churchId,
    cycleId,
    tx,
  }: CycleOpenInput): Promise<DomainError | undefined> {
    const modules = await this.churchModuleRepository.list({ churchId, tx });
    const scheduling = modules.find(({ module }) => module === this.module);
    if (scheduling?.lockedSince) return new ModuleLockedError();
    return (await this.participationRepository.hasCycleStaffing({
      churchId,
      cycleId,
      tx,
    }))
      ? new DraftStaffingReconciliationRequiredError({ cycleId })
      : undefined;
  }

  async previewOpen(input: CycleOpenInput): Promise<MinistryId[]> {
    const seedInput = await this.seedInput(input);
    return [...(await this.staffingSeeder.plannedMinistryIds(seedInput))];
  }

  async applyOpen(input: CycleOpenInput): Promise<void> {
    const seedInput = await this.seedInput(input);
    await this.staffingSeeder.seed(seedInput);
    await this.enqueueCycleReady(input);
  }

  /**
   * One participation per serving Ministry at its Schedule's stage; an open
   * Cycle's Event added by hand tells their leaders (N10 add).
   */
  async applyEventAdded(input: EventAddedInput): Promise<void> {
    const ministries = await this.participationRepository.seedParticipations({
      churchId: input.churchId,
      cycleId: input.cycle.id,
      eventId: input.event.id,
      tx: input.tx,
    });
    if (input.cycle.state === 'open' && input.actingUserId) {
      await this.enqueueEventAdded({
        ...input,
        actingUserId: input.actingUserId,
        ministries,
      });
    }
  }

  /**
   * One whole-block Shift per participation of the Event, served or not, as
   * before the extension point (both suspected bugs on #1655 kept). A Stopping
   * or stopped Ministry gets one only in an Event it serves: elsewhere it could
   * not staff the Shift, which would block its ask for availability.
   */
  async applyEventTimeBlockAdded({
    churchId,
    eventTimeBlock,
    tx,
  }: EventTimeBlockAddedInput): Promise<void> {
    await this.shiftRepository.createForEventTimeBlock({
      churchId,
      eventTimeBlock,
      tx,
    });
  }

  /**
   * The removal lock: a racing leader removal or preparation save of this
   * Event commits before the recalculation reads.
   */
  async lockEventChange({
    churchId,
    eventId,
    tx,
  }: EventChangeLockInput): Promise<void> {
    await this.participationRepository.lockByEvent({ churchId, eventId, tx });
  }

  /**
   * The active-Assignment clashes of one move scope against the rest of the
   * Church; on confirm, withdraws them, moves the Shifts by the same delta and
   * tells the leaders (N10 move).
   */
  async answerEventMove(input: EventMoveInput): Promise<EventMoveAnswer> {
    const { churchId, event, proposal, tx } = input;
    const { scope } = proposal;
    const eventTimeBlockId =
      scope.kind === 'eventTimeBlock' ? scope.eventTimeBlockId : undefined;
    const scopeAssignments =
      await this.assignmentRepository.listMoveScopeAssignments({
        churchId,
        eventId: event.id,
        eventTimeBlockId,
        tx,
      });
    const movedBlocks = proposal.eventTimeBlocks.filter(({ moved }) => moved);
    // A place whose Person deleted their account clashes with nobody.
    const scopeVolunteerIds = scopeAssignments.flatMap(({ volunteerId }) =>
      volunteerId ? [volunteerId] : [],
    );
    const { start: boundsStart, end: boundsEnd } = proposal.proposedEvent;
    // Every moved Shift lies inside the proposed Event bounds.
    const startTime = toDate({ instant: boundsStart });
    const endTime = toDate({ instant: boundsEnd });
    const excludedEventTimeBlockIds = movedBlocks.map(
      ({ eventTimeBlockId: movedId }) => movedId,
    );
    const candidates = await this.assignmentRepository.listMoveClashCandidates({
      churchId,
      volunteerIds: [...new Set(scopeVolunteerIds)],
      excludedEventTimeBlockIds,
      startTime,
      endTime,
      tx,
    });
    const clashes = findMoveClashes({
      deltaMs: proposal.deltaMs,
      scopeAssignments,
      candidates,
    });

    return {
      clashes,
      withdraw: ({ actingUserId }) =>
        this.withdrawClashes({ churchId, actingUserId, clashes, tx }),
      applyMove: async ({
        actingUserId,
        eventTimeBlockIds,
        previous,
        proposed,
      }) => {
        await this.shiftRepository.moveEventShifts({
          churchId,
          eventTimeBlockIds,
          deltaMs: proposal.deltaMs,
          tx,
        });
        await this.enqueueEventMoved({
          ...input,
          actingUserId,
          scopeAssignments,
          eventTimeBlockIds,
          previous,
          proposed,
        });
      },
    };
  }

  /**
   * Refuses dropping a staffed block, then the active-Assignment clashes once
   * each Shift follows its block; on confirm, withdraws them, retimes the
   * kept blocks' Shifts, clears the dropped blocks' UnavailableShifts and
   * tells the leaders.
   */
  async answerEventEdit(input: EventEditInput): Promise<EventEditAnswer> {
    const { churchId, event, eventTimeBlocks, proposal, now, tx } = input;
    const scopeAssignments =
      await this.assignmentRepository.listMoveScopeAssignments({
        churchId,
        eventId: event.id,
        tx,
      });
    assertNoStaffedDrop({ proposal, scopeAssignments });

    // Every retimed Shift lies inside the proposed Event bounds.
    const candidates = await this.assignmentRepository.listMoveClashCandidates({
      churchId,
      volunteerIds: [
        ...new Set(
          scopeAssignments.flatMap(({ volunteerId }) =>
            volunteerId ? [volunteerId] : [],
          ),
        ),
      ],
      excludedEventTimeBlockIds: eventTimeBlocks.map(({ id }) => id),
      startTime: toDate({ instant: proposal.proposedEvent.start }),
      endTime: toDate({ instant: proposal.proposedEvent.end }),
      tx,
    });
    const clashes = findEditClashes({
      proposal,
      scopeAssignments,
      candidates,
      now,
    });

    return {
      clashes,
      withdraw: ({ actingUserId }) =>
        this.withdrawClashes({ churchId, actingUserId, clashes, tx }),
      applyEdit: async ({
        actingUserId,
        retimedEventTimeBlocks,
        droppedEventTimeBlockIds,
        notifiedEventTimeBlockIds,
        previous,
        proposed,
      }) => {
        // Shifts follow their kept blocks.
        const shifts = await this.shiftRepository.listEventShifts({
          churchId,
          eventTimeBlockIds: retimedEventTimeBlocks.map(
            ({ eventTimeBlockId }) => eventTimeBlockId,
          ),
          tx,
        });
        const retimedById = new Map(
          retimedEventTimeBlocks.map((block) => [
            block.eventTimeBlockId,
            block,
          ]),
        );
        await this.shiftRepository.retimeShifts({
          churchId,
          shifts: shifts.flatMap(
            ({ shiftId, eventTimeBlockId, start, end }) => {
              const block = retimedById.get(eventTimeBlockId);
              if (!block) return [];
              return [
                {
                  shiftId,
                  ...proposeShiftBounds({
                    previousBlock: block.previous,
                    proposedBlock: block.proposed,
                    shift: { start, end },
                    now,
                  }),
                },
              ];
            },
          ),
          tx,
        });
        await this.unavailableShiftRepository.deleteScopeUnavailableShifts({
          churchId,
          eventTimeBlockIds: droppedEventTimeBlockIds,
          tx,
        });
        await this.enqueueEventMoved({
          ...input,
          actingUserId,
          scopeAssignments,
          eventTimeBlockIds: notifiedEventTimeBlockIds,
          previous,
          proposed,
        });
      },
    };
  }

  /**
   * The scope's active Assignments and participating Ministries, and their
   * impact; on confirm, tells the Volunteers and leaders, then cancels the
   * Assignments (closing their open SwapRequests), clears the scope's
   * UnavailableShifts and drops the Assignments from the last-told Schedules.
   */
  async answerEventCancellation(
    input: EventCancellationInput,
  ): Promise<EventCancellationAnswer> {
    const { churchId, cycle, event, scope, resolved, tx } = input;
    const eventTimeBlockId =
      scope.kind === 'eventTimeBlock' ? scope.eventTimeBlockId : undefined;
    const scopeAssignments =
      await this.assignmentRepository.listCancellationScopeAssignments({
        churchId,
        eventId: event.id,
        eventTimeBlockId,
        tx,
      });
    const ministries =
      await this.participationRepository.listScopeParticipatingMinistries({
        churchId,
        cycleId: cycle.id,
        eventId: event.id,
        eventTimeBlockIds: resolved.eventTimeBlockIds,
        tx,
      });
    const impact = summarizeCancellationImpact({
      assignments: scopeAssignments,
      ministries,
    });

    return {
      impact,
      hasPeopleAssigned: scopeAssignments.length > 0,
      cancel: async ({ actingUserId, hidden }) => {
        // Frozen before any write: the Shifts and counts the rows carry are
        // exactly what the writes below cancel.
        await this.enqueueEventCancelled({
          ...input,
          actingUserId,
          hidden,
          impact,
          scopeAssignments,
        });

        // A request raised while confirm waited is closed too: count closures.
        let openSwapRequestCount = 0;
        for (const { assignmentId } of scopeAssignments) {
          const closed = await this.assignmentLifecycle.cancel({
            churchId,
            assignmentId,
            actorId: actingUserId,
            tx,
          });
          if (closed) openSwapRequestCount += 1;
        }
        const { eventTimeBlockIds } = resolved;
        await this.unavailableShiftRepository.deleteScopeUnavailableShifts({
          churchId,
          eventTimeBlockIds,
          tx,
        });
        const assignmentIds = scopeAssignments.map(
          ({ assignmentId }) => assignmentId,
        );
        await this.participationRepository.removeLastToldAssignments({
          churchId,
          cycleId: cycle.id,
          assignmentIds,
          tx,
        });
        return { openSwapRequestCount };
      },
    };
  }

  /**
   * Kept Assignments stay on their Shifts, so their identity,
   * UnavailableShifts and open SwapRequests move with them.
   */
  private async withdrawClashes({
    churchId,
    actingUserId,
    clashes,
    tx,
  }: WithdrawClashesInput): Promise<void> {
    for (const { assignmentId } of clashes) {
      await this.assignmentLifecycle.remove({
        churchId,
        assignmentId,
        actorId: actingUserId,
        tx,
      });
    }
  }

  /** N10 add: one outbox row per recipient, in the planning transaction. */
  private async enqueueEventAdded({
    churchId,
    actingUserId,
    church,
    cycle,
    event,
    ministries,
    tx,
  }: EnqueueEventAddedInput): Promise<void> {
    const adminName =
      (await this.churchRepository.findUserName({
        userId: actingUserId,
        tx,
      })) ?? '';
    const recipients = await this.recipients.eventChangedRecipients({
      tx,
      churchId,
      ministryIds: ministries.map(({ id }) => id),
      actingUserId,
    });
    for (const { ministryIds, ...recipient } of recipients) {
      await this.notifications.enqueue({
        tx,
        kind: 'event_changed',
        to: [recipient],
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          eventId: event.id,
          eventTitle: event.title,
          adminName,
          churchName: church.name,
          churchTimezone: church.timezone,
          ministries: ministries.filter(({ id }) => ministryIds.includes(id)),
          change: { kind: 'add', start: event.start, end: event.end },
        },
        named: { admin: actingUserId },
      });
    }
  }

  /**
   * N10 move: one outbox row per leader of the affected Ministries (or
   * fallback admin), in the move transaction. The old bounds and the
   * pre-withdrawal Volunteers are facts only this transaction still knows.
   */
  private async enqueueEventMoved({
    actingUserId,
    church,
    cycle,
    event,
    scopeAssignments,
    eventTimeBlockIds,
    previous,
    proposed,
    tx,
  }: EnqueueEventMovedInput): Promise<void> {
    const churchId = church.id;
    const ministries =
      await this.participationRepository.listScopeParticipatingMinistries({
        churchId,
        cycleId: cycle.id,
        eventId: event.id,
        eventTimeBlockIds,
        tx,
      });
    if (ministries.length === 0) return;
    const adminName =
      (await this.churchRepository.findUserName({
        userId: actingUserId,
        tx,
      })) ?? '';
    const recipients = await this.recipients.eventChangedRecipients({
      tx,
      churchId,
      ministryIds: ministries.map(({ id }) => id),
      actingUserId,
    });
    const volunteersOf = (ministryIds: string[]) =>
      new Set(
        scopeAssignments
          .filter(
            ({ ministryId, volunteerId }) =>
              volunteerId !== null && ministryIds.includes(ministryId),
          )
          .map(({ volunteerId }) => volunteerId),
      ).size;
    for (const { ministryIds, ...recipient } of recipients) {
      const told = ministries.filter(({ id }) => ministryIds.includes(id));
      await this.notifications.enqueue({
        tx,
        kind: 'event_changed',
        to: [recipient],
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          eventId: event.id,
          eventTitle: event.title,
          adminName,
          churchName: church.name,
          churchTimezone: church.timezone,
          ministries: told.map(({ id, name }) => ({ id, name })),
          change: {
            kind: 'move',
            previousStart: previous.start,
            previousEnd: previous.end,
            start: proposed.start,
            end: proposed.end,
            volunteerCount: volunteersOf(ministryIds),
            impacts: told.map(({ id, name, answersGiven }) => ({
              ministryId: id,
              ministryName: name,
              volunteerCount: volunteersOf([id]),
              answersGiven,
            })),
          },
        },
        named: { admin: actingUserId },
      });
    }
  }

  /**
   * N9 per published Volunteer with all of their cancelled Shift lines, then
   * N10 `cancel` per leader (or fallback admin) of the participating
   * Ministries, counting only the Volunteers N9 tells. One transaction.
   */
  private async enqueueEventCancelled({
    actingUserId,
    church,
    impact,
    cycle,
    event,
    resolved,
    scopeAssignments,
    scope,
    hidden,
    tx,
  }: EnqueueEventCancelledInput): Promise<void> {
    const churchId = church.id;
    const hideable = {
      ...(scope.kind === 'eventTimeBlock' && {
        eventTimeBlockId: scope.eventTimeBlockId,
      }),
      ...(hidden && { hidden }),
    };
    const shiftsByUser = new Map<UserId, CancellationScopeAssignment[]>();
    for (const row of scopeAssignments.filter(({ published }) => published)) {
      const { userId } = row;
      // A Person who deleted their account is told nothing.
      if (userId === null) continue;
      shiftsByUser.set(userId, [...(shiftsByUser.get(userId) ?? []), row]);
    }
    for (const [userId, rows] of shiftsByUser) {
      await this.notifications.enqueue({
        tx,
        kind: 'event_cancelled',
        to: [{ userId, churchId }],
        data: {
          cycleId: cycle.id,
          eventId: event.id,
          eventTitle: event.title,
          ...hideable,
          start: resolved.start,
          churchName: church.name,
          churchTimezone: church.timezone,
          shifts: rows.map((row) => ({
            eventTitle: event.title,
            ministryId: row.ministryId,
            ministryName: row.ministryName,
            roleName: row.roleName,
            sectorName: row.sectorName,
            startsAt: row.shiftStart,
            endsAt: row.shiftEnd,
          })),
        },
      });
    }

    const { ministries } = impact;
    if (ministries.length === 0) return;
    const adminName =
      (await this.churchRepository.findUserName({
        userId: actingUserId,
        tx,
      })) ?? '';
    const recipients = await this.recipients.eventChangedRecipients({
      tx,
      churchId,
      ministryIds: ministries.map(({ ministryId }) => ministryId),
      actingUserId,
    });
    for (const { ministryIds, ...recipient } of recipients) {
      const impacts = ministries.filter(({ ministryId }) =>
        ministryIds.includes(ministryId),
      );
      await this.notifications.enqueue({
        tx,
        kind: 'event_changed',
        to: [recipient],
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          eventId: event.id,
          eventTitle: event.title,
          ...hideable,
          adminName,
          churchName: church.name,
          churchTimezone: church.timezone,
          ministries: impacts.map(({ ministryId, ministryName }) => ({
            id: ministryId,
            name: ministryName,
          })),
          change: {
            kind: 'cancel',
            start: resolved.start,
            end: resolved.end,
            impacts,
          },
        },
        named: { admin: actingUserId },
      });
    }
  }

  /** The pre-fill input for every block of the Events Open schedules. */
  private async seedInput({
    churchId,
    draftEvents,
    timeZone,
    tx,
  }: CycleOpenInput): Promise<SeedStaffingInput> {
    return {
      churchId,
      eventTimeBlocks: draftEvents.flatMap((eventGroup) =>
        eventGroup.eventTimeBlocks.map((eventTimeBlock) => ({
          eventId: eventGroup.event.id,
          eventTimeBlockId: eventTimeBlock.id,
          sourceTemplateTimeBlockId: eventTimeBlock.sourceTemplateTimeBlockId,
          startTime: eventTimeBlock.startTime,
          endTime: eventTimeBlock.endTime,
        })),
      ),
      setup: await this.staffingSeeder.loadSetup({
        churchId,
        timeZone,
        servingOnly: true,
        tx,
      }),
      tx,
    };
  }

  /**
   * N2 for each User actively leading a serving Ministry now, listing those
   * Ministries; whether they were pre-filled does not matter. A Stopping or
   * stopped one has nothing to prepare in this Cycle. No admin fallback: a
   * Church without leaders still opens.
   */
  private async enqueueCycleReady({
    churchId,
    cycleId,
    tx,
  }: CycleOpenInput): Promise<void> {
    const leaderships =
      await this.volunteerRepository.listActiveMinistryLeaderships({
        churchId,
        tx,
      });
    const ledIds = new Set(leaderships.map(({ ministryId }) => ministryId));
    const servingIds =
      await this.ministrySchedulingSettingsRepository.listServing({
        churchId,
        ministryIds: [...ledIds],
        tx,
      });
    const serving = new Set(servingIds);
    const ministryIdsByUser = new Map<UserId, MinistryId[]>();
    for (const { userId, ministryId } of leaderships) {
      if (!serving.has(ministryId)) continue;
      const ministryIds = ministryIdsByUser.get(userId) ?? [];
      if (!ministryIds.includes(ministryId)) ministryIds.push(ministryId);
      ministryIdsByUser.set(userId, ministryIds);
    }

    for (const [userId, ministryIds] of ministryIdsByUser) {
      await this.notifications.enqueue({
        tx,
        kind: 'cycle_ready_to_prepare',
        to: [{ userId, churchId }],
        data: { cycleId, ministryIds },
      });
    }
  }
}
