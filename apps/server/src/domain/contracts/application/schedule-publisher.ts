import type { ChurchId } from '../../branded-ids/church-id';
import type { CycleId } from '../../branded-ids/cycle-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { UserId } from '../../branded-ids/user-id';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type { IChurchNotifications } from './church-notifications';
import type {
  IScheduleChangeReader,
  ParticipationStaffingView,
} from './schedule-change-reader';
import type { ISchedulePublishedNotices } from './schedule-published-notices';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { PlanningEventRepository } from '@/domain/contracts/infrastructure/planning-event.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

export interface PublishCycleInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
  userId: UserId;
  confirmBelowFull?: boolean;
}

export interface SendScheduleUpdatesView {
  notifiedCount: number;
}

export interface PublishCycleParticipationOutcome {
  participationId: MinistryParticipationId;
  state: MinistryParticipation['state'];
  peopleNeeded: number;
  assignedCount: number;
}

export interface PublishCycleView {
  published: boolean;
  belowFull: boolean;
  participations: PublishCycleParticipationOutcome[];
  /** Set only on a below-full refusal: the places still to fill. */
  gapCount?: number;
}

export interface PublishCandidate {
  participation: MinistryParticipation;
  completion: ParticipationStaffingView;
}

export interface DbSchedulePublisherDependencies {
  churchRepository: ChurchRepository;
  cycleRepository: CycleRepository;
  eventRepository: PlanningEventRepository;
  ministryRepository: MinistryRepository;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  participationRepository: MinistryParticipationRepository;
  shiftRepository: ShiftRepository;
  unitOfWork: UnitOfWork;
  volunteerRepository: VolunteerRepository;
  scheduleChangeReader: IScheduleChangeReader;
  publishedNotices: ISchedulePublishedNotices;
}

export interface ISchedulePublisher {
  publishCycle(input: PublishCycleInput): Promise<PublishCycleView>;
  sendScheduleUpdates(
    input: PublishCycleInput,
  ): Promise<SendScheduleUpdatesView>;
}
