import { answerStatus } from '@church/domain-rules/answer-status';
import { NotFoundError } from '@lunalabs/building-blocks';
import {
  addMilliseconds,
  type Instant,
  isDayBeforeToday,
  millisecondsBetween,
  now,
  toDate,
  today,
} from '@lunalabs/time';
import {
  decodeAnswersListCursor,
  encodeAnswersListCursor,
} from '../domain/answers-list-cursor';
import type {
  AnswerStatus,
  AskPreview,
  AskScheduleInput,
  AskScheduleResult,
  CheckStatusRow,
  CompareRowsInput,
  CycleCheckStatuses,
  DbAvailabilityCheckManagerDependencies,
  EnsureAnswerByAheadInput,
  EnsureCycleAskableInput,
  FlaggedBlocksOfInput,
  GetAskPreviewInput,
  IAvailabilityCheckManager,
  ListCycleCheckStatusesInput,
  LockAskingOrRefuseInput,
  LockedSchedule,
  NotifyOpenedInput,
  OpenChecksInput,
  OpenChecksResult,
  PagedStatuses,
  PageStatusesInput,
  RemindAvailableAtInput,
  RemindScheduleInput,
  RemindScheduleResult,
  SetDeadlineInput,
} from '../domain/contracts/application/availability-check-manager';
import type { IAvailabilityOpener } from '../domain/contracts/application/availability-opener';
import type {
  AvailabilityCheckRepository,
  ListCheckShiftsByChecksInput,
} from '../domain/contracts/infrastructure/availability-check.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import { deriveScheduleStage } from '../domain/entities/ministry-participation';
import { AnswerByPastError } from '../domain/errors/answer-by-past';
import {
  AskBlockedFlaggedShiftsError,
  type FlaggedBlock,
} from '../domain/errors/ask-blocked-flagged-shifts';
import { AskNoEligibleVolunteersError } from '../domain/errors/ask-no-eligible-volunteers';
import { AskNoLiveShiftsError } from '../domain/errors/ask-no-live-shifts';
import { RemindOnCooldownError } from '../domain/errors/remind-on-cooldown';
import type { SchedulingNotificationRequestSchemas } from '../domain/scheduling-notification-kinds';
import { cycleAskRefusal } from '../domain/services/scheduling/schedule-asking';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';
import { foldName } from '@/shared/domain/fold-name';

const ASK_TRANSITION = 'ask_availability';
const DEADLINE_TRANSITION = 'set_deadline';
const REMIND_TRANSITION = 'remind';

function flaggedBlocksOf({
  servedShifts,
}: FlaggedBlocksOfInput): FlaggedBlock[] {
  const startByBlock = new Map(
    servedShifts
      .filter((shift) => shift.flagged)
      .map((shift) => [shift.eventTimeBlockId, shift.eventTimeBlockStartsAt]),
  );
  return Array.from(startByBlock, ([eventTimeBlockId, startsAt]) => ({
    eventTimeBlockId,
    startsAt,
  }));
}

/** Only a Sent Cycle that has not ended can be asked about. */
function ensureCycleAskable({
  cycle,
  timeZone,
  transition,
}: EnsureCycleAskableInput): void {
  const refusal = cycleAskRefusal({
    cycle,
    churchToday: today({ instant: now(), timeZone }),
  });
  if (refusal) {
    throw new IllegalStateTransitionError({ from: refusal, to: transition });
  }
}

/** A Deadline must be the Church's today or later. */
function ensureAnswerByAhead({ answerBy, timeZone }: EnsureAnswerByAheadInput) {
  if (!answerBy) return;
  if (isDayBeforeToday({ day: answerBy, instant: now(), timeZone })) {
    throw new AnswerByPastError();
  }
}

function answerStatusOf({
  state,
  unavailableShiftCount,
  shiftCount,
}: CheckStatusRow): AnswerStatus {
  const confirmed = state === 'confirmed';
  return answerStatus({ confirmed, unavailableShiftCount, shiftCount });
}

function compareRows({ left, right }: CompareRowsInput): number {
  return (
    left.volunteerName.localeCompare(right.volunteerName) ||
    left.volunteerId.localeCompare(right.volunteerId)
  );
}

/** Filters, totally orders (name, id) and keyset-pages the asked Volunteers. */
function pageStatuses({
  statuses,
  status,
  q,
  cursor,
  limit,
}: PageStatusesInput): PagedStatuses {
  const needle = q ? foldName({ value: q.trim() }) : undefined;
  const position = cursor ? decodeAnswersListCursor({ cursor }) : undefined;
  const after = position
    ? ({
        volunteerName: position.name,
        volunteerId: position.id,
      } as CheckStatusRow)
    : undefined;
  // list-order: the app computes the order: the keyset cursor uses this same comparison, over rows
  // built from several reads and filtered by a computed status
  const matching = statuses
    .filter((row) => !status || answerStatusOf(row) === status)
    .filter(
      (row) =>
        !needle || foldName({ value: row.volunteerName }).includes(needle),
    )
    .sort((left, right) => compareRows({ left, right }))
    .filter((row) => !after || compareRows({ left: row, right: after }) > 0);
  if (limit === undefined || matching.length <= limit) {
    return { statuses: matching, nextCursor: null };
  }
  const page = matching.slice(0, limit);
  const last = page.at(-1);
  return {
    statuses: page,
    nextCursor: last
      ? encodeAnswersListCursor({
          name: last.volunteerName,
          id: last.volunteerId,
        })
      : null,
  };
}

export class DbAvailabilityCheckManager implements IAvailabilityCheckManager {
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly availabilityCheckRepository: AvailabilityCheckRepository;
  private readonly cycleRepository: CycleRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly churchRepository: ChurchRepository;
  private readonly availabilityOpener: IAvailabilityOpener;
  private readonly notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  private readonly unitOfWork: UnitOfWork;
  private readonly reminderCooldownMs: number;

  constructor({
    participationRepository,
    availabilityCheckRepository,
    cycleRepository,
    ministryRepository,
    churchRepository,
    availabilityOpener,
    notifications,
    unitOfWork,
    config,
  }: DbAvailabilityCheckManagerDependencies) {
    this.participationRepository = participationRepository;
    this.availabilityCheckRepository = availabilityCheckRepository;
    this.cycleRepository = cycleRepository;
    this.ministryRepository = ministryRepository;
    this.churchRepository = churchRepository;
    this.availabilityOpener = availabilityOpener;
    this.notifications = notifications;
    this.unitOfWork = unitOfWork;
    this.reminderCooldownMs = config.availability.reminderCooldownMs;
  }

  async getAskPreview(input: GetAskPreviewInput): Promise<AskPreview> {
    const { churchId, cycleId, ministryId } = input;
    const ministry = await this.ministryRepository.getById({
      churchId,
      id: ministryId,
    });
    if (ministry.deletedAt)
      throw new NotFoundError(`Ministry not found: ${ministryId}`);
    await this.cycleRepository.getById({ churchId, cycleId });

    const [eligibleMemberships, servedShifts, rolesWithoutHolders] =
      await Promise.all([
        this.availabilityCheckRepository.listEligibleMemberships(input),
        this.availabilityCheckRepository.listServedShifts(input),
        this.availabilityCheckRepository.listRolesWithoutHolders(input),
      ]);
    return {
      eligibleVolunteerCount: eligibleMemberships.length,
      shiftCount: servedShifts.length,
      eventCount: new Set(servedShifts.map((shift) => shift.eventId)).size,
      flaggedBlocks: flaggedBlocksOf({ servedShifts }),
      rolesWithoutHolders,
    };
  }

  async askSchedule({
    churchId,
    ministryId,
    cycleId,
    answerBy,
  }: AskScheduleInput): Promise<AskScheduleResult> {
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
    });

    return this.unitOfWork.run(async (tx) => {
      const scope = { churchId, ministryId, cycleId, tx };
      // An archived Ministry is not found for new use.
      await this.ministryRepository.lockActive({
        churchId,
        ministryId,
        strength: 'share',
        tx,
      });
      const cycle = await this.cycleRepository.getById({
        churchId,
        cycleId,
        tx,
      });
      ensureCycleAskable({ cycle, timeZone, transition: ASK_TRANSITION });
      ensureAnswerByAhead({ answerBy, timeZone });

      // Locked so a concurrent repeat Ask sees the moved state and refuses.
      const participations =
        await this.participationRepository.lockSchedule(scope);
      for (const participation of participations) {
        participation.askAvailability();
      }

      const servedShifts =
        await this.availabilityCheckRepository.listServedShifts(scope);
      if (servedShifts.length === 0) {
        throw new AskNoLiveShiftsError();
      }
      const flaggedBlocks = flaggedBlocksOf({ servedShifts });
      if (flaggedBlocks.length > 0) {
        throw new AskBlockedFlaggedShiftsError({ flaggedBlocks });
      }

      const eligible =
        await this.availabilityCheckRepository.listEligibleMemberships(scope);
      if (eligible.length === 0) {
        throw new AskNoEligibleVolunteersError();
      }

      for (const participation of participations) {
        await this.participationRepository.updateState({
          churchId,
          participationId: participation.id,
          state: participation.state,
          tx,
        });
      }
      await this.availabilityCheckRepository.createAskRecord({
        ...scope,
        askedAt: toDate({ instant: now() }),
        answerBy,
      });
      const opened = await this.openChecks({ ...scope, eligible });
      const rolesWithoutHolders =
        await this.availabilityCheckRepository.listRolesWithoutHolders(scope);

      return { ...opened, rolesWithoutHolders };
    });
  }

  async remindSchedule({
    churchId,
    ministryId,
    cycleId,
  }: RemindScheduleInput): Promise<RemindScheduleResult> {
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
    });

    return this.unitOfWork.run(async (tx) => {
      const scope = { churchId, ministryId, cycleId, tx };
      const { askRecord, published } = await this.lockAskingOrRefuse({
        ...scope,
        timeZone,
        transition: REMIND_TRANSITION,
        allowPublished: true,
      });

      const remindedAt = now();
      const remindAvailableAt = this.remindAvailableAt(askRecord);
      if (remindAvailableAt) {
        throw new RemindOnCooldownError({ remindAvailableAt });
      }

      // Read before the sweep: a check it creates gets the opened notice, never the reminder.
      const memberships =
        await this.availabilityCheckRepository.listActiveMemberships(scope);
      const checks = await this.availabilityCheckRepository.listByCycle({
        churchId,
        cycleId,
        ministryMembershipIds: memberships.map(
          ({ ministryMembershipId }) => ministryMembershipId,
        ),
        tx,
      });
      const pendingCheckIds = new Map(
        checks
          .filter(({ state }) => state === 'pending')
          .map(({ ministryMembershipId, id }) => [ministryMembershipId, id]),
      );
      // After publishing, only a check that could still fill an open spot is reminded.
      const reachable = published
        ? await this.checksWithOpenSpot({
            churchId,
            checkIds: [...pendingCheckIds.values()],
            tx,
          })
        : new Set(pendingCheckIds.values());
      const notConfirmed = memberships.flatMap((membership) => {
        const checkId = pendingCheckIds.get(membership.ministryMembershipId);
        return checkId !== undefined && reachable.has(checkId)
          ? [{ ...membership, checkId }]
          : [];
      });

      // A published Schedule opens no check.
      const createdCheckCount = published
        ? 0
        : (
            await this.openChecks({
              ...scope,
              eligible:
                await this.availabilityCheckRepository.listEligibleMemberships(
                  scope,
                ),
            })
          ).createdCheckCount;
      for (const { checkId, userId } of notConfirmed) {
        await this.notifications.enqueue({
          tx,
          kind: 'availability_reminder',
          to: [{ userId, churchId }],
          data: {
            cycleId,
            ministryId,
            checkId,
          },
        });
      }
      await this.availabilityCheckRepository.stampReminded({
        ...scope,
        remindedAt: toDate({ instant: remindedAt }),
      });

      return {
        remindedCount: notConfirmed.length,
        newCheckCount: createdCheckCount,
        remindAvailableAt: addMilliseconds({
          instant: remindedAt,
          milliseconds: this.reminderCooldownMs,
        }),
      };
    });
  }

  /**
   * Takes the Schedule lock through the opener and refuses unless the
   * Schedule is still asking, or with `allowPublished` asked and published (an
   * archived Ministry or unknown Cycle is not found), so a concurrent Publish
   * waits. Returns the ask record and whether the Schedule is published.
   */
  private async lockAskingOrRefuse({
    transition,
    allowPublished = false,
    ...input
  }: LockAskingOrRefuseInput): Promise<LockedSchedule> {
    const { refusal, askRecord } =
      await this.availabilityOpener.lockAskingSchedule(input);
    const published = allowPublished && refusal === 'published';
    if ((refusal && !published) || !askRecord) {
      throw new IllegalStateTransitionError({
        from: refusal ?? 'not_asked',
        to: transition,
      });
    }
    return { askRecord, published };
  }

  /** The checks covering a Shift with an unfilled spot that has not started. */
  private async checksWithOpenSpot(
    input: ListCheckShiftsByChecksInput,
  ): Promise<Set<string>> {
    const shifts =
      await this.availabilityCheckRepository.listCheckShiftsByChecks({
        ...input,
        shifts: 'held-roles',
        openSpotOnly: true,
      });
    return new Set(
      shifts.map(({ availabilityCheckId }) => availabilityCheckId),
    );
  }

  /**
   * Opens the eligible Volunteers' missing checks through the opener's create
   * path; a withdrawn check stays withdrawn. The Schedule is already locked.
   */
  private async openChecks({
    churchId,
    ministryId,
    cycleId,
    tx,
    eligible,
  }: OpenChecksInput): Promise<OpenChecksResult> {
    const { schedules } = await this.availabilityOpener.open({
      churchId,
      ministryId,
      cycleId,
      ministryMembershipIds: eligible.map(
        ({ ministryMembershipId }) => ministryMembershipId,
      ),
      path: 'create',
      tx,
    });
    const created = schedules.flatMap((schedule) => schedule.created);
    await this.notifyOpened({
      churchId,
      ministryId,
      cycleId,
      tx,
      eligible,
      created,
    });
    return {
      createdCheckCount: created.length,
      notifiedVolunteerCount: created.length,
    };
  }

  /** Enqueues availability_opened for exactly the Volunteers of the opened checks. */
  private async notifyOpened({
    churchId,
    ministryId,
    cycleId,
    tx,
    eligible,
    created,
  }: NotifyOpenedInput): Promise<void> {
    const recipientsByMembership = new Map(
      eligible.map(({ ministryMembershipId, userId }) => [
        ministryMembershipId,
        userId,
      ]),
    );
    for (const { checkId, ministryMembershipId } of created) {
      const userId = recipientsByMembership.get(ministryMembershipId);
      if (!userId) continue;
      await this.notifications.enqueue({
        tx,
        kind: 'availability_opened',
        to: [{ userId, churchId }],
        data: { cycleId, ministryId, checkId },
      });
    }
  }

  async setDeadline({
    churchId,
    ministryId,
    cycleId,
    answerBy,
  }: SetDeadlineInput): Promise<void> {
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
    });

    await this.unitOfWork.run(async (tx) => {
      const scope = { churchId, ministryId, cycleId, tx };
      await this.lockAskingOrRefuse({
        ...scope,
        timeZone,
        transition: DEADLINE_TRANSITION,
      });
      ensureAnswerByAhead({ answerBy, timeZone });

      await this.availabilityCheckRepository.setAnswerBy({
        ...scope,
        answerBy,
      });
    });
  }

  async listCycleCheckStatuses(
    input: ListCycleCheckStatusesInput,
  ): Promise<CycleCheckStatuses> {
    const { churchId, cycleId, ministryId } = input;
    const ministry = await this.ministryRepository.getById({
      churchId,
      id: ministryId,
    });
    if (ministry.deletedAt)
      throw new NotFoundError(`Ministry not found: ${ministryId}`);
    await this.cycleRepository.getById({ churchId, cycleId });

    const [
      memberships,
      markCounts,
      shiftTotals,
      answerBy,
      askRecord,
      servingRows,
    ] = await Promise.all([
      this.availabilityCheckRepository.listActiveMemberships(input),
      this.availabilityCheckRepository.listCheckMarkCounts(input),
      this.availabilityCheckRepository.listRelevantShiftTotals(input),
      this.availabilityCheckRepository.findAnswerBy(input),
      this.availabilityCheckRepository.findAskRecord(input),
      this.participationRepository.listScheduleServingStates({
        churchId,
        ministryIds: [ministryId],
        cycleIds: [cycleId],
      }),
    ]);
    const checks = await this.availabilityCheckRepository.listByCycle({
      churchId,
      cycleId,
      ministryMembershipIds: memberships.map(
        ({ ministryMembershipId }) => ministryMembershipId,
      ),
    });
    const checkByMembershipId = new Map(
      checks.map((check) => [check.ministryMembershipId, check]),
    );
    const marksByCheckId = new Map(
      markCounts.map((row) => [
        row.availabilityCheckId,
        row.unavailableShiftCount,
      ]),
    );
    const shiftsByMembershipId = new Map(
      shiftTotals.map((row) => [row.ministryMembershipId, row.shiftCount]),
    );

    const statuses = memberships.flatMap<CheckStatusRow>(
      ({ ministryMembershipId, volunteerId, volunteerName }) => {
        const check = checkByMembershipId.get(ministryMembershipId);
        if (!check) return [];
        return {
          volunteerId: volunteerId as string,
          volunteerName,
          state: check.state,
          confirmedAt: check.confirmedAt,
          unavailableShiftCount: marksByCheckId.get(check.id) ?? 0,
          shiftCount: shiftsByMembershipId.get(ministryMembershipId) ?? 0,
        };
      },
    );

    const pendingCheckIds = checks.flatMap(({ id, state }) =>
      state === 'pending' ? [id] : [],
    );
    const published =
      deriveScheduleStage({
        servingStates: servingRows.map(({ state }) => state),
      }) === 'published';
    // The same reach as remindSchedule.
    const remindable = published
      ? (await this.checksWithOpenSpot({ churchId, checkIds: pendingCheckIds }))
          .size
      : pendingCheckIds.length;

    const counts: Record<AnswerStatus, number> = {
      pending: 0,
      available: 0,
      partial: 0,
      unavailable: 0,
    };
    for (const row of statuses) counts[answerStatusOf(row)] += 1;
    const { statuses: page, nextCursor } = pageStatuses({
      statuses,
      status: input.status,
      q: input.q,
      cursor: input.cursor,
      limit: input.limit,
    });

    return {
      asked: statuses.length,
      confirmed: statuses.length - counts.pending,
      remindable,
      answerBy,
      remindAvailableAt: this.remindAvailableAt({
        lastRemindedAt: askRecord?.lastRemindedAt ?? null,
      }),
      counts,
      statuses: page,
      nextCursor,
    };
  }

  /** Null unless a past Remind still holds the cooldown. */
  private remindAvailableAt({
    lastRemindedAt,
  }: RemindAvailableAtInput): Instant | null {
    if (!lastRemindedAt) return null;
    const availableAt = addMilliseconds({
      instant: lastRemindedAt,
      milliseconds: this.reminderCooldownMs,
    });
    const waitMs = millisecondsBetween({ start: now(), end: availableAt });
    return waitMs > 0 ? availableAt : null;
  }
}
