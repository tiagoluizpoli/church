import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { SwapRequestId } from '../../branded-ids/swap-request-id';
import type {
  ClosedSwapRequestStatus,
  LeaderSwapRequestStatus,
  SwapRequest,
  SwapRequestCoverRestore,
  SwapRequestStatus,
} from '../../entities/swap-request';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import type { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { UndoWindow } from '@/modules/core/domain/contracts/application/undo-window';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** The spot a request was raised on, so it still names it after its Assignment is gone. */
export interface SwapRequestSpot {
  shiftId: ShiftId;
  roleId: RoleId;
  sectorId: SectorId;
}

export interface CreateSwapRequestInput {
  swapRequest: SwapRequest;
  spot: SwapRequestSpot;
  tx?: TransactionContext;
}

export interface FindOpenSwapRequestInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  tx?: TransactionContext;
}

export interface ListOpenAssignmentIdsInput {
  churchId: ChurchId;
  assignmentIds: AssignmentId[];
}

export interface ListAnswerableSwapRequestIdsInput {
  churchId: ChurchId;
  swapRequestIds: SwapRequestId[];
}

export interface CloseOpenSwapRequestInput extends FindOpenSwapRequestInput {
  status: ClosedSwapRequestStatus;
  closedBy?: UserId;
}

export interface FindSwapRequestByIdInput {
  churchId: ChurchId;
  swapRequestId: SwapRequestId;
  tx?: TransactionContext;
}

export interface CloseOpenSwapRequestByIdInput
  extends FindSwapRequestByIdInput {
  status: ClosedSwapRequestStatus;
  closedBy: UserId;
  reply?: string;
  /** The window the close can be undone in; kept on the request until undone. */
  undo?: UndoWindow;
  /** A cover's outcome, kept on the request until undone. */
  cover?: SwapRequestCoverOutcome;
}

/** What a cover records on the request it closes. */
export interface SwapRequestCoverOutcome {
  placedMessage?: string;
  replacementVolunteerId?: VolunteerId;
  restore: SwapRequestCoverRestore;
}

/** One Assignment whose Replacement mark is read or cleared. */
export interface ReplacementAssignmentInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  tx?: TransactionContext;
}

/** The Assignments whose Replacement marks are read. */
export interface ListReplacementAssignmentIdsInput {
  churchId: ChurchId;
  assignmentIds: AssignmentId[];
}

export interface MarkSwapRequestReplacementInput
  extends FindSwapRequestByIdInput {
  /** The Assignment the cover put the Replacement in with. */
  assignmentId: AssignmentId;
}

/** How a Replacement stepped into a covered request: never who asked or why. */
export interface ReplacementCoverRow {
  /** Who covered it. */
  arrangedByName: string | null;
  /** The cover's message to the Replacement. */
  placedMessage: string | null;
}

export interface ReopenUndoneSwapRequestInput extends FindSwapRequestByIdInput {
  undoKey: UndoKey;
}

export interface ListLeaderSwapRequestsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId?: CycleId;
  /** Only requests reported in this status; both when absent. */
  status?: LeaderSwapRequestStatus;
}

export interface SetSwapRequestMarkInput extends FindSwapRequestByIdInput {
  userId: UserId;
  /** Shows the mark to the requester; the implementation's `setMark` says what absent means. */
  shared?: boolean;
}

/**
 * Who marked a request "looking into it": both null once that leader deleted
 * their account (spec #1545); the mark stays and reads "Conta excluída".
 */
export interface SwapRequestLookingRow {
  userId: UserId | null;
  name: string | null;
  since: Instant;
  /** Whether its holder shows it to the requester. */
  shared: boolean;
}

/** One request with the Shift line facts the leader read shows. */
export interface LeaderSwapRequestRow {
  id: SwapRequestId;
  assignmentId: AssignmentId;
  /** As stored; the reader derives `expired` once the Shift has started. */
  status: 'open' | 'expired';
  note?: string;
  raisedAt: Instant;
  cycleId: CycleId;
  /** Null once the Volunteer's Person deleted their account. */
  volunteerName: string | null;
  eventTitle: string;
  roleName: string;
  sectorName: string;
  startsAt: Instant;
  endsAt: Instant;
  looking?: SwapRequestLookingRow;
  /** When the latest earlier request on the same Assignment was kept. */
  earlierKeptAt?: Instant;
}

export interface FindSwapRequestForLeaderInput
  extends FindSwapRequestByIdInput {
  ministryId: MinistryId;
}

/** One request of a Ministry in any status, named by the spot it was raised on. */
export interface LeaderSwapRequestReadRow {
  id: SwapRequestId;
  status: SwapRequestStatus;
  note?: string;
  reply?: string;
  placedMessage?: string;
  raisedAt: Instant;
  closedAt?: Instant;
  volunteerName: string;
  /** Who took the spot, when a cover put someone in; null once they deleted their account. */
  replacementName?: string | null;
  /** Who closed it; null once they deleted their account. */
  closedByName?: string | null;
  eventTitle: string;
  roleName: string;
  sectorName: string;
  shiftId: ShiftId;
  roleId: RoleId;
  sectorId: SectorId;
  startsAt: Instant;
  endsAt: Instant;
}

export interface SwapRequestRepository {
  /** Any request of the Ministry, resolved ones included; null when its spot is unknown or in another Ministry. */
  findForLeader(
    input: FindSwapRequestForLeaderInput,
  ): Promise<LeaderSwapRequestReadRow | null>;
  /** The Ministry's open requests, plus expired ones until their Shift ends. */
  listForLeader(
    input: ListLeaderSwapRequestsInput,
  ): Promise<LeaderSwapRequestRow[]>;
  /** Which of these requests are open, their Shift not started. */
  listAnswerableIds(
    input: ListAnswerableSwapRequestIdsInput,
  ): Promise<SwapRequestId[]>;
  /** Throws `SwapRequestAlreadyOpenError` when the Assignment already has an open request. */
  create(input: CreateSwapRequestInput): Promise<void>;
  findOpenByAssignment(
    input: FindOpenSwapRequestInput,
  ): Promise<SwapRequest | null>;
  /** The Assignment's most recent request in any status, if any. */
  findLatestByAssignment(
    input: FindOpenSwapRequestInput,
  ): Promise<SwapRequest | null>;
  /** When the Assignment's most recently kept request was kept, if any was. */
  findLatestKeptAt(input: FindOpenSwapRequestInput): Promise<Instant | null>;
  /** Which of these Assignments carry an open request. */
  listOpenAssignmentIds(
    input: ListOpenAssignmentIdsInput,
  ): Promise<AssignmentId[]>;
  /** Which of these Assignments a told cover put a Replacement in with. */
  listReplacementAssignmentIds(
    input: ListReplacementAssignmentIdsInput,
  ): Promise<AssignmentId[]>;
  /** The told cover this Assignment's Replacement stepped into, if any. */
  findReplacementCover(
    input: ReplacementAssignmentInput,
  ): Promise<ReplacementCoverRow | null>;
  /** Records the Assignment a cover put the Replacement in with. */
  markReplacement(input: MarkSwapRequestReplacementInput): Promise<void>;
  /** A moved Assignment is no longer the one a cover created: drops its mark. */
  clearReplacement(input: ReplacementAssignmentInput): Promise<void>;
  findById(input: FindSwapRequestByIdInput): Promise<SwapRequest | null>;
  /** Closes this request only while it is still open; false when a concurrent close won. Never deletes. */
  closeOpenById(input: CloseOpenSwapRequestByIdInput): Promise<boolean>;
  /**
   * Undoes a close: reopens the request whose close carries `undoKey`, keeping
   * its reason, raise time and mark and clearing the outcome, messages, who
   * took the spot and with which Assignment, the cover's restore record and
   * the window.
   * False when its close no longer carries that key.
   */
  reopenUndone(input: ReopenUndoneSwapRequestInput): Promise<boolean>;
  /** Marks a still-open request as looked into by `userId`, taking it over; false when it is not open. */
  setMarkIfOpen(input: SetSwapRequestMarkInput): Promise<boolean>;
  /** Clears the mark of a still-open request only when `userId` holds it; false when it is not open. */
  clearOwnMarkIfOpen(input: SetSwapRequestMarkInput): Promise<boolean>;
  /** Closes the Assignment's open request only while it is still open; false when none was (already closed or none raised). Never deletes. */
  closeOpenByAssignment(input: CloseOpenSwapRequestInput): Promise<boolean>;
}
