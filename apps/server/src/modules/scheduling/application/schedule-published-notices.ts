import { NotFoundError } from '@lunalabs/building-blocks';
import type { IScheduleChangeReader } from '../domain/contracts/application/schedule-change-reader';
import type {
  ISchedulePublishedNotices,
  SchedulePublishedNoticesDependencies,
  SendFirstAssignmentInput,
  SendSchedulePublishedInput,
} from '../domain/contracts/application/schedule-published-notices';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { SchedulingNotificationRequestSchemas } from '../domain/scheduling-notification-kinds';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';

export class SchedulePublishedNotices implements ISchedulePublishedNotices {
  private readonly churchRepository: ChurchRepository;
  private readonly cycleRepository: CycleRepository;
  private readonly eventRepository: PlanningEventRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly volunteerRepository: VolunteerRepository;
  private readonly scheduleChangeReader: IScheduleChangeReader;

  constructor({
    churchRepository,
    cycleRepository,
    eventRepository,
    ministryRepository,
    notifications,
    participationRepository,
    volunteerRepository,
    scheduleChangeReader,
  }: SchedulePublishedNoticesDependencies) {
    this.churchRepository = churchRepository;
    this.cycleRepository = cycleRepository;
    this.eventRepository = eventRepository;
    this.ministryRepository = ministryRepository;
    this.notifications = notifications;
    this.participationRepository = participationRepository;
    this.volunteerRepository = volunteerRepository;
    this.scheduleChangeReader = scheduleChangeReader;
  }

  async sendFirstAssignment({
    churchId,
    participation,
    volunteerId,
    tx,
  }: SendFirstAssignmentInput): Promise<void> {
    if (participation.state !== 'published') return;
    const { ministryId } = participation;
    const { cycleId } = await this.eventRepository.getEvent({
      churchId,
      eventId: participation.eventId,
      tx,
    });
    const schedule = { churchId, ministryId, cycleId };
    const told = await this.participationRepository.listScheduleLastTold({
      ...schedule,
      tx,
    });
    // Told before, even of nothing left: later changes go through schedule updated.
    if (told.some((row) => row.volunteerId === volunteerId)) return;
    const [published, events] = await Promise.all([
      this.participationRepository.listPublishedScheduleParticipations({
        churchId,
        schedules: [{ ministryId, cycleId }],
        tx,
      }),
      this.eventRepository.listCycleEvents({ churchId, cycleId, tx }),
    ]);
    await this.send({
      schedule,
      participations: published.map((row) => row.participation),
      events,
      volunteerId,
      tx,
    });
  }

  async send({
    schedule,
    participations,
    events,
    volunteerId,
    tx,
  }: SendSchedulePublishedInput): Promise<void> {
    const [church, ministry, cycle] = await Promise.all([
      this.churchRepository.getById({ id: schedule.churchId, tx }),
      this.ministryRepository.getById({
        churchId: schedule.churchId,
        id: schedule.ministryId,
        tx,
      }),
      this.cycleRepository.getById({
        churchId: schedule.churchId,
        cycleId: schedule.cycleId,
        tx,
      }),
    ]);
    const byVolunteer =
      await this.scheduleChangeReader.collectScheduleAssignments({
        input: schedule,
        participations,
        events,
        tx,
      });
    if (volunteerId) {
      for (const id of byVolunteer.keys())
        if (id !== volunteerId) byVolunteer.delete(id);
    }
    const volunteers = await this.volunteerRepository.listByIds({
      churchId: schedule.churchId,
      ids: [...byVolunteer.keys()],
      tx,
    });
    if (volunteers.length !== byVolunteer.size) {
      throw new NotFoundError('An assigned Volunteer could not be found');
    }
    for (const volunteer of volunteers) {
      const assignments = byVolunteer.get(volunteer.id);
      if (!assignments) continue;
      await this.participationRepository.saveScheduleLastTold({
        churchId: schedule.churchId,
        ministryId: schedule.ministryId,
        cycleId: schedule.cycleId,
        volunteerId: volunteer.id,
        assignments,
        tx,
      });
      await this.notifications.enqueue({
        tx,
        kind: 'schedule_published',
        to: [{ userId: volunteer.userId, churchId: schedule.churchId }],
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          ministryId: ministry.id,
          ministryName: ministry.name,
          churchName: church.name,
          churchTimezone: church.timezone,
          shifts: assignments.map(
            ({ eventTitle, startsAt, endsAt, roleName, sectorName }) => ({
              eventTitle,
              startsAt,
              endsAt,
              roleName,
              sectorName,
            }),
          ),
        },
      });
    }
  }
}
