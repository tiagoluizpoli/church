import type { ChurchId } from '../../branded-ids/church-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { EventWithEventTimeBlocks } from '../../entities/event';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type { IChurchNotifications } from './church-notifications';
import type {
  IScheduleChangeReader,
  ScheduleScopeInput,
} from './schedule-change-reader';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { PlanningEventRepository } from '@/domain/contracts/infrastructure/planning-event.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

export interface SendSchedulePublishedInput {
  schedule: ScheduleScopeInput;
  /** The published participations whose Assignments are told. */
  participations: MinistryParticipation[];
  events: EventWithEventTimeBlocks[];
  /** Tells only this Volunteer; every assigned Volunteer when omitted. */
  volunteerId?: VolunteerId;
  tx: TransactionContext;
}

export interface SendFirstAssignmentInput {
  churchId: ChurchId;
  /** The participation the new Assignment belongs to, read under its lock. */
  participation: MinistryParticipation;
  volunteerId: VolunteerId;
  tx: TransactionContext;
}

/**
 * Schedule published: tells each Volunteer their Assignments in the Schedule
 * and saves that as their last-told baseline.
 */
export interface ISchedulePublishedNotices {
  send(input: SendSchedulePublishedInput): Promise<void>;
  /**
   * A board edit's Assignment in a published Schedule, for a Volunteer never
   * told about that Schedule: schedule published at once (#1423). Nothing
   * otherwise.
   */
  sendFirstAssignment(input: SendFirstAssignmentInput): Promise<void>;
}

export interface SchedulePublishedNoticesDependencies {
  churchRepository: ChurchRepository;
  cycleRepository: CycleRepository;
  eventRepository: PlanningEventRepository;
  ministryRepository: MinistryRepository;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  participationRepository: MinistryParticipationRepository;
  volunteerRepository: VolunteerRepository;
  scheduleChangeReader: IScheduleChangeReader;
}
