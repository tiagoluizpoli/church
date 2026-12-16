import type { IAssignmentLifecycle } from './assignment-lifecycle';
import type {
  EventAddedInput,
  EventChangeWithdrawInput,
} from './calendar-change';
import type { IChurchNotifications } from './church-notifications';
import type { IChurchRecipients } from './church-recipients';
import type { IUsualSetupStaffingSeeder } from './usual-setup-staffing-seeder';
import type { ChurchId, EventTimeBlockId, UserId } from '@/domain/branded-ids';
import type { AssignmentRepository } from '@/domain/contracts/infrastructure/assignment.repository';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type {
  MinistryParticipationRepository,
  SeededMinistry,
} from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { PlanningEventRepository } from '@/domain/contracts/infrastructure/planning-event.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';
import type { Church } from '@/domain/entities/church';
import type { Cycle } from '@/domain/entities/cycle';
import type { Event } from '@/domain/entities/event';
import type {
  InstantBounds,
  MoveClash,
  MoveScopeAssignment,
} from '@/domain/services/planning/event-move.types';

export interface SchedulingCalendarChangeDependencies {
  participationRepository: MinistryParticipationRepository;
  staffingSeeder: IUsualSetupStaffingSeeder;
  volunteerRepository: VolunteerRepository;
  notifications: IChurchNotifications;
  shiftRepository: ShiftRepository;
  churchRepository: ChurchRepository;
  recipients: IChurchRecipients;
  assignmentRepository: AssignmentRepository;
  eventRepository: PlanningEventRepository;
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
