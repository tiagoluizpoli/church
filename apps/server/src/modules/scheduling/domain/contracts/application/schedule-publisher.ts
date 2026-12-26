import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type {
  IScheduleChangeReader,
  ParticipationStaffingView,
} from './schedule-change-reader';
import type { ISchedulePublishedNotices } from './schedule-published-notices';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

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
