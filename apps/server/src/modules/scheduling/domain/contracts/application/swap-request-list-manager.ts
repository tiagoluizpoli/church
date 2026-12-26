import type { Instant } from '@lunalabs/time';
import type { SwapRequestId } from '../../branded-ids/swap-request-id';
import type {
  LeaderSwapRequestStatus,
  SwapRequestStatus,
} from '../../entities/swap-request';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { SwapRequestRepository } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';

export interface ListLeaderSwapRequestsCommand {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId?: CycleId;
  /** Only requests reported in this status; both when absent. */
  status?: LeaderSwapRequestStatus;
  /** The caller, so the mark can say whether it is theirs. */
  userId: UserId;
}

/** Who is looking into a request; the requester sees it only when shared. */
export interface LeaderSwapRequestLooking {
  /** Null once that leader deleted their account (spec #1545). */
  name: string | null;
  isMine: boolean;
  since: Instant;
  /** Whether its holder shows it to the requester. */
  shared: boolean;
}

/** The leader/admin view of one request; the only read that carries the note. */
export interface LeaderSwapRequest {
  id: string;
  assignmentId: string;
  /** Null once the Volunteer's Person deleted their account. */
  volunteerName: string | null;
  eventTitle: string;
  roleName: string;
  sectorName: string;
  startsAt: Instant;
  endsAt: Instant;
  note?: string;
  raisedAt: Instant;
  status: 'open' | 'expired';
  looking?: LeaderSwapRequestLooking;
  /** When an earlier request on the same Assignment was kept. */
  earlierKeptAt?: Instant;
}

export interface ScheduleSwapRequests {
  cycleId: string;
  /** Open requests only; expired ones are listed but never counted. */
  openCount: number;
  requests: LeaderSwapRequest[];
}

export interface LeaderSwapRequestsView {
  schedules: ScheduleSwapRequests[];
}

export interface ReadLeaderSwapRequestCommand {
  churchId: ChurchId;
  ministryId: MinistryId;
  swapRequestId: SwapRequestId;
}

/** One request of the Ministry in any status, for the read-only outcome. */
export interface LeaderSwapRequestRead {
  id: string;
  /** `expired` also for a request still open once its Shift started. */
  status: SwapRequestStatus;
  volunteerName: string;
  eventTitle: string;
  roleName: string;
  sectorName: string;
  shiftId: string;
  roleId: string;
  sectorId: string;
  startsAt: Instant;
  endsAt: Instant;
  note?: string;
  raisedAt: Instant;
  /** Null: a Person who deleted their account took the spot. */
  coveredBy?: string | null;
  /** Null: a Person who deleted their account closed it. */
  resolvedBy?: string | null;
  resolvedAt?: Instant;
  reply?: string;
  placedMessage?: string;
}

export interface ISwapRequestListManager {
  listForLeader(
    input: ListLeaderSwapRequestsCommand,
  ): Promise<LeaderSwapRequestsView>;
  /** Throws `NotFoundError` for an unknown request or one of another Ministry. */
  readForLeader(
    input: ReadLeaderSwapRequestCommand,
  ): Promise<LeaderSwapRequestRead>;
}

export interface DbSwapRequestListManagerDependencies {
  swapRequestRepo: SwapRequestRepository;
}
