import type { Assignment } from '../../entities/assignment';
import type { SwapRequest } from '../../entities/swap-request';
import type { SchedulingNotificationRequestSchemas } from '../../scheduling-notification-kinds';
import type {
  IScheduleBaseline,
  ScheduledAssignmentSnapshot,
} from './schedule-baseline';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { UndoWindow } from '@/modules/core/domain/contracts/application/undo-window';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { SwapRequestRepository } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindOpenCoverInput {
  churchId: ChurchId;
  /** The Assignment a board edit is about to move, replace or remove. */
  assignment: Assignment;
  tx: TransactionContext;
}

/** An open Swap request a board edit is about to close, with the spot it was raised on. */
export interface OpenCover {
  request: SwapRequest;
  assignment: Assignment;
  spot: ScheduledAssignmentSnapshot;
}

export interface SendCoverNoticesInput {
  churchId: ChurchId;
  cover: OpenCover;
  /** The leader whose board edit closed the request. */
  actorId: UserId;
  /**
   * Where the spot went: the moved Assignment (same Volunteer) or the
   * replacement's (newly placed). Absent when it was removed.
   */
  after?: Assignment;
  /** The balloon's cover: both notices wait for its undo window. Board edits send at once. */
  hold?: UndoWindow;
  /** The leader's message to the requester. */
  message?: string;
  /** The leader's message to the newly placed person. */
  placedMessage?: string;
  tx: TransactionContext;
}

/**
 * What a board edit outside the balloon (move, reassign or remove on an
 * Assignment with an open Swap request) tells people once it closed the
 * request as covered: covered requester, and newly placed for a reassign, at
 * once, with no message and not held. Both are written into the last-told
 * baseline so the next schedule updated leaves them out.
 */
export interface ISwapRequestCoverNotices {
  /** The open request on the Assignment, read before the edit closes it; null when none. */
  findOpen(input: FindOpenCoverInput): Promise<OpenCover | null>;
  send(input: SendCoverNoticesInput): Promise<void>;
}

export interface SwapRequestCoverNoticesDependencies {
  churchRepository: ChurchRepository;
  ministryRepository: MinistryRepository;
  swapRequestRepository: SwapRequestRepository;
  volunteerRepository: VolunteerRepository;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  scheduleBaseline: IScheduleBaseline;
}
