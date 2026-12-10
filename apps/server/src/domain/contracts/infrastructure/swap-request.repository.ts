import type { Instant } from '@church/time';
import type {
  AssignmentId,
  ChurchId,
  CycleId,
  MinistryId,
  RoleId,
  SectorId,
  ShiftId,
  SwapRequestId,
  UndoKey,
  UserId,
  VolunteerId,
} from '../../branded-ids';
import type {
  ClosedSwapRequestStatus,
  LeaderSwapRequestStatus,
  SwapRequest,
  SwapRequestCoverRestore,
  SwapRequestStatus,
} from '../../entities/swap-request';
import type { TransactionContext } from './transaction-context';
import type { UndoWindow } from '@/domain/contracts/application/undo-window';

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
  /** Shows the mark to the requester; absent keeps a held mark's choice, a fresh mark starts unshared. */
  shared?: boolean;
}

/** Who marked a request "looking into it". */
export interface SwapRequestLookingRow {
  userId: UserId;
  name: string;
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
  volunteerName: string;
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
  /** Who took the spot, when a cover put someone in. */
  replacementName?: string;
  /** Who closed it. */
  closedByName?: string;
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
  findById(input: FindSwapRequestByIdInput): Promise<SwapRequest | null>;
  /** Closes this request only while it is still open; false when a concurrent close won. Never deletes. */
  closeOpenById(input: CloseOpenSwapRequestByIdInput): Promise<boolean>;
  /**
   * Undoes a close: reopens the request whose close carries `undoKey`, keeping
   * its reason, raise time and mark and clearing the outcome, messages, who
   * took the spot, the cover's restore record and the window.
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
