import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type { IAssignmentLifecycle } from './assignment-lifecycle';
import type {
  EventAddedInput,
  EventCancellationImpact,
  EventCancellationInput,
  EventCancelledInput,
  EventChangeWithdrawInput,
} from './calendar-change';
import type { IChurchNotifications } from './church-notifications';
import type { IChurchRecipients } from './church-recipients';
import type { IUsualSetupStaffingSeeder } from './usual-setup-staffing-seeder';
import type { ChurchId } from '@/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/domain/branded-ids/event-time-block-id';
import type { UserId } from '@/domain/branded-ids/user-id';
import type { AssignmentRepository } from '@/domain/contracts/infrastructure/assignment.repository';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type {
  MinistryParticipationRepository,
  SeededMinistry,
} from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { UnavailableShiftRepository } from '@/domain/contracts/infrastructure/unavailable-shift.repository';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';
import type { Church } from '@/domain/entities/church';
import type { Cycle } from '@/domain/entities/cycle';
import type { Event } from '@/domain/entities/event';
import type { InstantBounds } from '@/domain/services/planning/event-move.types';
import type { CancellationScopeAssignment } from '@/domain/services/scheduling/event-cancellation-staffing.types';
import type {
  MoveClash,
  MoveScopeAssignment,
} from '@/domain/services/scheduling/event-move-staffing.types';

export interface SchedulingCalendarChangeDependencies {
  participationRepository: MinistryParticipationRepository;
  staffingSeeder: IUsualSetupStaffingSeeder;
  volunteerRepository: VolunteerRepository;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  shiftRepository: ShiftRepository;
  churchRepository: ChurchRepository;
  recipients: IChurchRecipients;
  assignmentRepository: AssignmentRepository;
  unavailableShiftRepository: UnavailableShiftRepository;
  assignmentLifecycle: IAssignmentLifecycle;
}

export interface EnqueueEventAddedInput extends EventAddedInput {
  actingUserId: UserId;
  ministries: SeededMinistry[];
}

export interface WithdrawClashesInput extends EventChangeWithdrawInput {
  churchId: ChurchId;
  clashes: MoveClash[];
  tx: TransactionContext;
}

export interface EnqueueEventMovedInput {
  actingUserId: UserId;
  church: Church;
  cycle: Cycle;
  event: Event;
  /** The scope's active Assignments before any withdrawal. */
  scopeAssignments: MoveScopeAssignment[];
  /** The changed blocks: their Ministries are told. */
  eventTimeBlockIds: EventTimeBlockId[];
  previous: InstantBounds;
  proposed: InstantBounds;
  tx: TransactionContext;
}

export interface EnqueueEventCancelledInput
  extends EventCancellationInput,
    EventCancelledInput {
  /** The impact the leaders are told, as read under the confirm's locks. */
  impact: EventCancellationImpact;
  /** The scope's active Assignments before any cancellation. */
  scopeAssignments: CancellationScopeAssignment[];
}
