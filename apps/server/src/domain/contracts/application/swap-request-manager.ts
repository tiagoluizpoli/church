import type { AppConfig } from '@church/app-config';
import type { Instant } from '@church/time';
import type {
  AssignmentId,
  ChurchId,
  MinistryId,
  SwapRequestId,
  UndoKey,
  UserId,
  VolunteerId,
} from '../../branded-ids';
import type { Assignment } from '../../entities/assignment';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { Shift } from '../../entities/shift';
import type {
  SwapRequest,
  SwapRequestStatus,
} from '../../entities/swap-request';
import type { IAuthorityManager } from '@/domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '@/domain/contracts/application/church-notifications';
import type { IChurchRecipients } from '@/domain/contracts/application/church-recipients';
import type {
  IUndoWindows,
  UndoWindow,
} from '@/domain/contracts/application/undo-window';
import type { AssignmentRepository } from '@/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/domain/contracts/infrastructure/assignment-audit.repository';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { EventRepository } from '@/domain/contracts/infrastructure/event.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { RoleRepository } from '@/domain/contracts/infrastructure/role.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '@/domain/contracts/infrastructure/swap-request.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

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

/** Sets (or takes over) or clears the caller's "looking into it" mark. */
export interface MarkSwapRequestCommand {
  churchId: ChurchId;
  /** The leader or ChurchAdmin, already authorized for `ministryId`. */
  userId: UserId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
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
   * Reopens a request the caller closed, as it was before (reason, raise time,
   * mark), and cancels its held Notifications, in one transaction. Only the
   * closer, only within the window (`UndoWindowClosedError`), and only while
   * the Assignment is unchanged since (`SwapRequestChangedError`).
   */
  undo(input: UndoSwapRequestCommand): Promise<void>;
  /** Marks an open request as looked into by the caller, taking it over; sends nothing. */
  mark(input: MarkSwapRequestCommand): Promise<void>;
  /** Clears the caller's own mark on an open request; another's mark is left as is. Sends nothing. */
  unmark(input: MarkSwapRequestCommand): Promise<void>;
}

export interface AssertOwnAssignmentInput {
  churchId: ChurchId;
  userId: UserId;
  ownerVolunteerId: VolunteerId;
  tx?: TransactionContext;
}

export interface AssertClosedInMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
  raisedBy: UserId;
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
  notifications: IChurchNotifications;
  undoWindows: IUndoWindows;
  auditRepo: AssignmentAuditRepository;
  authorityManager: Pick<IAuthorityManager, 'decideAuthority'>;
  unitOfWork: UnitOfWork;
  config: AppConfig;
}
