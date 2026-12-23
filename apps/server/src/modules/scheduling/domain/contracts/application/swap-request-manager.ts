import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { SwapRequestId } from '../../branded-ids/swap-request-id';
import type { Assignment } from '../../entities/assignment';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { Shift } from '../../entities/shift';
import type {
  SwapRequest,
  SwapRequestCoverRestore,
  SwapRequestStatus,
} from '../../entities/swap-request';
import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type {
  IAssignmentFactsReader,
  IAssignmentLifecycle,
} from './assignment-lifecycle';
import type { IScheduleBaseline } from './schedule-baseline';
import type { ISwapRequestCoverNotices } from './swap-request-cover-notices';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IChurchRecipients } from '@/modules/core/domain/contracts/application/church-recipients';
import type {
  IUndoWindows,
  UndoWindow,
} from '@/modules/core/domain/contracts/application/undo-window';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';
import type { SchedulingPermissionQuestion } from '@/modules/scheduling/domain/permissions/scheduling-access';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface RaiseSwapRequestCommand {
  churchId: ChurchId;
  userId: UserId;
  assignmentId: AssignmentId;
  note?: string;
}

export type WithdrawSwapRequestCommand = Omit<RaiseSwapRequestCommand, 'note'>;

export interface KeepSwapRequestCommand {
  churchId: ChurchId;
  /** The answering leader or ChurchAdmin, already authorized for `ministryId`. */
  userId: UserId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
  reply?: string;
}

export interface CoverSwapRequestCommand {
  churchId: ChurchId;
  /** The covering leader or ChurchAdmin, already authorized for `ministryId`. */
  userId: UserId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
  /** Who takes the spot; absent leaves it open ("Só tirar"). */
  replacementVolunteerId?: VolunteerId;
  /** The leader's message to the requester. */
  reply?: string;
  /** The leader's message to the person who takes the spot. */
  placedMessage?: string;
}

/** Undoes the caller's own close of a request within its undo window. */
export interface UndoSwapRequestCommand {
  churchId: ChurchId;
  /** The leader or ChurchAdmin, already authorized for `ministryId`. */
  userId: UserId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
  /** The `undoKey` the close answered with. */
  undoKey: UndoKey;
}

export interface RaisedInMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  raisedBy: UserId;
  tx: TransactionContext;
}

/** Clears the caller's "looking into it" mark. */
export interface UnmarkSwapRequestCommand {
  churchId: ChurchId;
  /** The leader or ChurchAdmin, already authorized for `ministryId`. */
  userId: UserId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
}

/** Sets (or takes over) the caller's "looking into it" mark. */
export interface MarkSwapRequestCommand extends UnmarkSwapRequestCommand {
  /** Shows the mark to the requester; the repository's `setMark` says what absent means. */
  shared?: boolean;
}

export interface RaisedSwapRequest {
  id: SwapRequestId;
  assignmentId: AssignmentId;
  status: SwapRequestStatus;
  note?: string;
  raisedAt: Instant;
}

export interface ISwapRequestManager {
  raise(input: RaiseSwapRequestCommand): Promise<RaisedSwapRequest>;
  /** Closes the caller's open request as `withdrawn`; never touches the Assignment or notifies. */
  withdraw(input: WithdrawSwapRequestCommand): Promise<void>;
  /**
   * Closes the open request as `kept` and holds N8 under a new undo window,
   * which it answers with; never touches the Assignment.
   */
  keep(input: KeepSwapRequestCommand): Promise<UndoWindow>;
  /**
   * Covers the open request in one transaction: replaces or removes its
   * Assignment under the board's rules, closes it as covered with the
   * messages and who took the spot, records both people's last-told baseline
   * and holds covered requester and newly placed under a new undo window,
   * which it answers with.
   */
  cover(input: CoverSwapRequestCommand): Promise<UndoWindow>;
  /**
   * Reopens a request the caller closed, as it was before (reason, raise time,
   * mark), and cancels its held Notifications, in one transaction. Only the
   * closer, only within the window (`UndoWindowClosedError`), and only while
   * the Assignment is unchanged since (`SwapRequestChangedError`). A cover's
   * undo also restores the requester's Assignment under its own id, removes
   * the replacement's and reverts both baselines, under the board's rules.
   */
  undo(input: UndoSwapRequestCommand): Promise<void>;
  /** Marks an open request as looked into by the caller, taking it over (sharing carries over); sends nothing. */
  mark(input: MarkSwapRequestCommand): Promise<void>;
  /** Clears the caller's own mark on an open request; another's mark is left as is. Sends nothing. */
  unmark(input: UnmarkSwapRequestCommand): Promise<void>;
}

export interface AssertOwnAssignmentInput {
  churchId: ChurchId;
  userId: UserId;
  /** Null on a place a deleted account holds: nobody's own. */
  ownerVolunteerId: VolunteerId | null;
  tx?: TransactionContext;
}

export interface AssertClosedInMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
  raisedBy: UserId;
  tx: TransactionContext;
}

export interface ShiftStartedInput {
  churchId: ChurchId;
  /** An Assignment's Shift; none reads as not started. */
  shiftId?: ShiftId;
  tx: TransactionContext;
}

export interface LoadAnswerableInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
  tx: TransactionContext;
}

/** An open, not-started request of the Ministry with the facts its answer needs. */
export interface AnswerableSwapRequest {
  request: SwapRequest;
  assignment: Assignment;
  participation: MinistryParticipation;
  shift: Shift;
}

/** A covered request's undo, inside the undo's transaction. */
export interface UndoCoverInput {
  churchId: ChurchId;
  userId: UserId;
  ministryId: MinistryId;
  undoKey: UndoKey;
  request: SwapRequest;
  restore: SwapRequestCoverRestore;
  tx: TransactionContext;
}

export interface DbSwapRequestManagerDependencies {
  swapRequestRepo: SwapRequestRepository;
  assignmentRepo: AssignmentRepository;
  participationRepo: MinistryParticipationRepository;
  shiftRepo: ShiftRepository;
  eventRepo: EventRepository;
  ministryRepo: MinistryRepository;
  roleRepo: RoleRepository;
  churchRepo: ChurchRepository;
  volunteerRepo: VolunteerRepository;
  recipients: IChurchRecipients;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  undoWindows: IUndoWindows;
  auditRepo: AssignmentAuditRepository;
  /** Covering goes through the board's own Assignment rules and writes. */
  assignmentLifecycle: IAssignmentLifecycle;
  assignmentFactsReader: IAssignmentFactsReader;
  coverNotices: ISwapRequestCoverNotices;
  scheduleBaseline: IScheduleBaseline;
  cycleRepo: CycleRepository;
  authorityManager: Pick<
    IAuthorityManager<SchedulingPermissionQuestion>,
    'decidePermission'
  >;
  unitOfWork: UnitOfWork;
  config: AppConfig;
}
