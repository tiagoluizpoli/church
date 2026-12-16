import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type {
  IScheduleChangeReader,
  ScheduleScopeInput,
} from './schedule-change-reader';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { EventWithEventTimeBlocks } from '@/modules/core/domain/entities/event';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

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
