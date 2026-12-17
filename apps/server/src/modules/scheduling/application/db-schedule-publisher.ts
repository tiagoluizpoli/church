import { NotFoundError } from '@lunalabs/building-blocks';
import { compareCalendarDays, now, today } from '@lunalabs/time';
import type { IScheduleChangeReader } from '../domain/contracts/application/schedule-change-reader';
import type { ISchedulePublishedNotices } from '../domain/contracts/application/schedule-published-notices';
import type {
  DbSchedulePublisherDependencies,
  ISchedulePublisher,
  PublishCandidate,
  PublishCycleInput,
  PublishCycleParticipationOutcome,
  PublishCycleView,
  SendScheduleUpdatesView,
} from '../domain/contracts/application/schedule-publisher';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import {
  NoUnsentChangesError,
  ScheduleAlreadyPublishedError,
  ScheduleHasNoAssignmentsError,
} from '../domain/errors/schedule-publish';
import type { SchedulingNotificationRequestSchemas } from '../domain/scheduling-notification-kinds';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

function toPublishCycleOutcome(
  candidate: PublishCandidate,
): PublishCycleParticipationOutcome {
  return {
    participationId: candidate.participation.id,
    state: candidate.participation.state,
    peopleNeeded: candidate.completion.peopleNeeded,
    assignedCount: candidate.completion.assignedCount,
  };
}

export class DbSchedulePublisher implements ISchedulePublisher {
  private readonly churchRepository: ChurchRepository;
  private readonly cycleRepository: CycleRepository;
  private readonly eventRepository: PlanningEventRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly shiftRepository: ShiftRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly volunteerRepository: VolunteerRepository;
  private readonly scheduleChangeReader: IScheduleChangeReader;
  private readonly publishedNotices: ISchedulePublishedNotices;

  constructor({
    churchRepository,
    cycleRepository,
    eventRepository,
    ministryRepository,
    notifications,
    participationRepository,
    shiftRepository,
    unitOfWork,
    volunteerRepository,
    scheduleChangeReader,
    publishedNotices,
  }: DbSchedulePublisherDependencies) {
    this.churchRepository = churchRepository;
    this.cycleRepository = cycleRepository;
    this.eventRepository = eventRepository;
    this.ministryRepository = ministryRepository;
    this.notifications = notifications;
    this.participationRepository = participationRepository;
    this.shiftRepository = shiftRepository;
    this.unitOfWork = unitOfWork;
    this.volunteerRepository = volunteerRepository;
    this.scheduleChangeReader = scheduleChangeReader;
    this.publishedNotices = publishedNotices;
  }

  async publishCycle(input: PublishCycleInput): Promise<PublishCycleView> {
    await this.ministryRepository.getById({
      churchId: input.churchId,
      id: input.ministryId,
    });
    const cycle = await this.cycleRepository.getById({
      churchId: input.churchId,
      cycleId: input.cycleId,
    });

    const church = await this.churchRepository.getById({ id: input.churchId });
    if (
      cycle.state !== 'sent' ||
      compareCalendarDays({
        left: cycle.endDate,
        right: today({ instant: now(), timeZone: church.timezone }),
      }) < 0
    ) {
      throw new IllegalStateTransitionError({
        from: cycle.state,
        to: 'published',
      });
    }

    return this.unitOfWork.run(async (tx) => {
      const eventGroups = await this.eventRepository.listCycleEvents({
        churchId: input.churchId,
        cycleId: input.cycleId,
        tx,
      });

      // Use the shared Schedule lock order used by other Schedule mutations.
      const lockedParticipations =
        await this.participationRepository.lockSchedule({
          churchId: input.churchId,
          ministryId: input.ministryId,
          cycleId: input.cycleId,
          tx,
        });

      // Only availability-requested / assign participations are publishable;
      // prepare ones are not yet assigned and already-published ones are
      // reported unchanged.
      const publishable: PublishCandidate[] = [];
      const alreadyPublished: PublishCandidate[] = [];

      for (const eventGroup of eventGroups) {
        if (eventGroup.event.status === 'cancelled') continue;
        const participation = lockedParticipations.find(
          (item) => item.eventId === eventGroup.event.id,
        );
        if (!participation) continue;
        const completion =
          await this.scheduleChangeReader.readParticipationCompletion({
            churchId: input.churchId,
            participationId: participation.id,
            tx,
          });
        if (participation.state === 'published') {
          alreadyPublished.push({ participation, completion });
        } else if (
          participation.state === 'availability_requested' ||
          participation.state === 'assigning'
        ) {
          publishable.push({ participation, completion });
        }
      }

      if (publishable.length === 0 && alreadyPublished.length > 0) {
        throw new ScheduleAlreadyPublishedError();
      }
      if (publishable.length === 0) {
        throw new IllegalStateTransitionError({
          from: 'prepare',
          to: 'published',
        });
      }
      if (
        ![...publishable, ...alreadyPublished].some(
          ({ completion }) => completion.assignedCount > 0,
        )
      ) {
        throw new ScheduleHasNoAssignmentsError();
      }

      const anyBelowFull = publishable.some(
        (candidate) => candidate.completion.completionPercent < 100,
      );

      // Below-full without confirmation: reject the whole batch, no writes.
      if (anyBelowFull && input.confirmBelowFull !== true) {
        const gapCount = publishable.reduce(
          (total, { completion }) => total + completion.gapCount,
          0,
        );
        return {
          published: false,
          belowFull: true,
          gapCount,
          participations: [...publishable, ...alreadyPublished].map(
            toPublishCycleOutcome,
          ),
        };
      }

      for (const { participation, completion } of publishable) {
        if (participation.state === 'availability_requested') {
          participation.startAssigning();
        }
        participation.publish({
          completionPercent: completion.completionPercent,
          confirmBelowFull: true,
        });
        await this.participationRepository.updateState({
          churchId: input.churchId,
          participationId: participation.id,
          state: participation.state,
          tx,
        });
      }

      await this.publishedNotices.send({
        schedule: input,
        participations: [...publishable, ...alreadyPublished].map(
          ({ participation }) => participation,
        ),
        events: eventGroups,
        tx,
      });

      return {
        published: true,
        belowFull: anyBelowFull,
        participations: [...publishable, ...alreadyPublished].map(
          toPublishCycleOutcome,
        ),
      };
    });
  }

  async sendScheduleUpdates(
    input: PublishCycleInput,
  ): Promise<SendScheduleUpdatesView> {
    await this.ministryRepository.getById({
      churchId: input.churchId,
      id: input.ministryId,
    });
    await this.cycleRepository.getById({
      churchId: input.churchId,
      cycleId: input.cycleId,
    });
    return this.unitOfWork.run(async (tx) => {
      const participations = await this.participationRepository.lockSchedule({
        ...input,
        tx,
      });
      if (participations.length === 0)
        throw new NotFoundError('Schedule not found');
      const events = await this.eventRepository.listCycleEvents({
        churchId: input.churchId,
        cycleId: input.cycleId,
        tx,
      });
      const blockRequirements =
        await this.shiftRepository.listRequirementsByEventTimeBlocks({
          churchId: input.churchId,
          eventTimeBlockIds: events.flatMap(({ eventTimeBlocks }) =>
            eventTimeBlocks.map(({ id }) => id),
          ),
          tx,
        });
      const published = participations.filter(
        (item) =>
          item.state === 'published' &&
          events.some(
            ({ event }) =>
              event.id === item.eventId && event.status !== 'cancelled',
          ),
      );
      const current =
        await this.scheduleChangeReader.collectScheduleAssignments({
          input,
          participations: published,
          events,
          tx,
        });
      const baseline = await this.participationRepository.listScheduleLastTold({
        ...input,
        tx,
      });
      const changed = this.scheduleChangeReader.compareScheduleAssignments({
        events,
        blockRequirements,
        baseline,
        current,
        at: now(),
      });
      if (changed.length === 0) throw new NoUnsentChangesError();
      const [church, ministry, cycle, volunteers] = await Promise.all([
        this.churchRepository.getById({ id: input.churchId, tx }),
        this.ministryRepository.getById({
          churchId: input.churchId,
          id: input.ministryId,
          tx,
        }),
        this.cycleRepository.getById({
          churchId: input.churchId,
          cycleId: input.cycleId,
          tx,
        }),
        this.volunteerRepository.listByIds({
          churchId: input.churchId,
          ids: changed.map(({ id }) => id),
          tx,
        }),
      ]);
      if (volunteers.length !== changed.length)
        throw new NotFoundError('An assigned Volunteer could not be found');
      const ids = new Set([
        ...baseline.map(({ volunteerId }) => volunteerId),
        ...current.keys(),
      ]);
      for (const id of ids) {
        await this.participationRepository.saveScheduleLastTold({
          churchId: input.churchId,
          ministryId: input.ministryId,
          cycleId: input.cycleId,
          volunteerId: id,
          assignments: current.get(id) ?? [],
          tx,
        });
      }
      for (const volunteer of volunteers) {
        const changes = changed.find(({ id }) => id === volunteer.id)?.changes;
        if (!changes) throw new NotFoundError('Volunteer changes not found');
        await this.notifications.enqueue({
          tx,
          kind: 'schedule_updated',
          to: [{ userId: volunteer.userId, churchId: input.churchId }],
          data: {
            cycleId: cycle.id,
            cycleName: cycle.name,
            ministryId: ministry.id,
            ministryName: ministry.name,
            churchName: church.name,
            churchTimezone: church.timezone,
            changes,
          },
        });
      }
      return { notifiedCount: changed.length };
    });
  }
}
