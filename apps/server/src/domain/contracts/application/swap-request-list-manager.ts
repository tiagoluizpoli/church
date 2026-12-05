import type { Instant } from '@church/time';
import type { ChurchId, CycleId, MinistryId, UserId } from '../../branded-ids';
import type { SwapRequestRepository } from '@/domain/contracts/infrastructure/swap-request.repository';

export interface ListLeaderSwapRequestsCommand {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId?: CycleId;
  /** The caller, so the mark can say whether it is theirs. */
  userId: UserId;
}

/** Who is looking into a request; only leaders and ChurchAdmins ever see it. */
export interface LeaderSwapRequestLooking {
  name: string;
  isMine: boolean;
  since: Instant;
}

/** The leader/admin view of one request; the only read that carries the note. */
export interface LeaderSwapRequest {
  id: string;
  assignmentId: string;
  volunteerName: string;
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

export interface ISwapRequestListManager {
  listForLeader(
    input: ListLeaderSwapRequestsCommand,
  ): Promise<LeaderSwapRequestsView>;
}

export interface DbSwapRequestListManagerDependencies {
  swapRequestRepo: SwapRequestRepository;
}
