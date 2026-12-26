import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type { IAssignmentLifecycle } from './assignment-lifecycle';
import type { IUsualSetupStaffingSeeder } from './usual-setup-staffing-seeder';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type {
  EventAddedInput,
  EventCancellationImpact,
  EventCancellationInput,
  EventCancelledInput,
  EventChangeWithdrawInput,
} from '@/modules/core/domain/contracts/application/calendar-change';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IChurchRecipients } from '@/modules/core/domain/contracts/application/church-recipients';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { Church } from '@/modules/core/domain/entities/church';
import type { Cycle } from '@/modules/core/domain/entities/cycle';
import type { Event } from '@/modules/core/domain/entities/event';
import type { InstantBounds } from '@/modules/core/domain/services/planning/event-move.types';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type {
  MinistryParticipationRepository,
  SeededMinistry,
} from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';
import type { CancellationScopeAssignment } from '@/modules/scheduling/domain/services/scheduling/event-cancellation-staffing.types';
import type {
  MoveClash,
  MoveScopeAssignment,
} from '@/modules/scheduling/domain/services/scheduling/event-move-staffing.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface SchedulingCalendarChangeDependencies {
  participationRepository: MinistryParticipationRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  staffingSeeder: IUsualSetupStaffingSeeder;
  volunteerRepository: VolunteerRepository;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  shiftRepository: ShiftRepository;
  churchRepository: ChurchRepository;
  recipients: IChurchRecipients;
  assignmentRepository: AssignmentRepository;
  unavailableShiftRepository: UnavailableShiftRepository;
  assignmentLifecycle: IAssignmentLifecycle;
  /** Scheduling's own state, read inside `guardOpen`. */
  churchModuleRepository: ChurchModuleRepository;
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
