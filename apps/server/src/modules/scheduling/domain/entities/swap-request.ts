import { Entity } from '@lunalabs/building-blocks';
import { compareInstants, type Instant, now } from '@lunalabs/time';
import type { AssignmentId } from '../branded-ids/assignment-id';
import type { MinistryParticipationId } from '../branded-ids/ministry-participation-id';
import type { ShiftId } from '../branded-ids/shift-id';
import type { ShiftRequirementId } from '../branded-ids/shift-requirement-id';
import type { SwapRequestId } from '../branded-ids/swap-request-id';
import {
  SwapRequestNoteTooLongError,
  SwapRequestNotOpenError,
  SwapRequestReasonTooShortError,
} from '../errors/swap-request';
import type { ScheduleAssignmentSnapshot } from '../schedule-last-told';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { UndoWindow } from '@/modules/core/domain/contracts/application/undo-window';
import type { SwapRequestSpot } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';

export const SWAP_REQUEST_STATUS_OPTIONS = [
  'open',
  'covered',
  'kept',
  'withdrawn',
  'expired',
] as const;
export type SwapRequestStatus = (typeof SWAP_REQUEST_STATUS_OPTIONS)[number];
export type ClosedSwapRequestStatus = Exclude<SwapRequestStatus, 'open'>;

export interface IsSwapRequestExpiredInput {
  status: SwapRequestStatus;
  shiftStart: Instant;
  at: Instant;
}

export const LEADER_SWAP_REQUEST_STATUS_OPTIONS = ['open', 'expired'] as const;
/** A listed request's reported status; a started `open` one reads as expired. */
export type LeaderSwapRequestStatus =
  (typeof LEADER_SWAP_REQUEST_STATUS_OPTIONS)[number];

/** Expiry is derived, never stored: a request still `open` once its Shift has started reads as expired. */
export function isSwapRequestExpired({
  status,
  shiftStart,
  at,
}: IsSwapRequestExpiredInput): boolean {
  return (
    status === 'open' && compareInstants({ left: shiftStart, right: at }) <= 0
  );
}

/** The requester's Assignment as a cover removed it, to restore under its own id. */
export interface CoveredAssignment {
  participationId: MinistryParticipationId;
  shiftId: ShiftId;
  roleId: RoleId;
  shiftRequirementId: ShiftRequirementId;
  volunteerId: VolunteerId;
  assignedAt: Instant;
  assignedBy?: UserId;
}

/** What undoing a cover puts back. */
export interface SwapRequestCoverRestore {
  assignment: CoveredAssignment;
  /** The replacement's Assignment, when the cover put someone in. */
  replacementAssignmentId?: AssignmentId;
  /** The requester's last-told entry for the Assignment, when they had been told it. */
  told?: ScheduleAssignmentSnapshot;
}

export interface SwapRequestProps {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  status: SwapRequestStatus;
  note?: string;
  reply?: string;
  raisedBy: UserId;
  raisedAt: Instant;
  closedBy?: UserId;
  closedAt?: Instant;
  /** Who marked it "looking into it", and since when; kept after it closes. */
  lookingBy?: UserId;
  lookingSince?: Instant;
  /** Whether the mark's holder shows it to the requester. */
  lookingShared?: boolean;
  /** The undo window of the close that ended it, until that close is undone. */
  undoWindow?: UndoWindow;
  /** A cover's message to the person who took the spot. */
  placedMessage?: string;
  /** Who took the spot, when a cover put someone in. */
  replacementVolunteerId?: VolunteerId;
  /** What undoing its cover puts back, until that cover is undone. */
  coverRestore?: SwapRequestCoverRestore;
  /** The spot it was raised on, while its Shift, Role and Sector still exist. */
  spot?: SwapRequestSpot;
}

export interface SwapRequestInput {
  props: SwapRequestProps;
  id: SwapRequestId;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface RaiseSwapRequestInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  /** The required reason; the API field keeps its old name. */
  note?: string;
  raisedBy: UserId;
  /** From `appConfig.swapRequest.noteMinLength`, passed by the use case. */
  noteMinLength: number;
  /** From `appConfig.swapRequest.noteMaxLength`, passed by the use case. */
  noteMaxLength: number;
}

export interface CloseSwapRequestInput {
  status: ClosedSwapRequestStatus;
  closedBy?: UserId;
  reply?: string;
}

/** A Volunteer's ask that their leader change one Assignment; it never changes the Assignment itself. */
export class SwapRequest extends Entity<SwapRequestProps, SwapRequestId> {
  constructor({ props, id, createdAt, updatedAt }: SwapRequestInput) {
    super({ props, id, createdAt, updatedAt });
  }

  /**
   * A new open request with its required reason, trimmed; the
   * one-open-per-Assignment rule is enforced by the use case and the repository.
   */
  static raise({
    churchId,
    assignmentId,
    note,
    raisedBy,
    noteMinLength,
    noteMaxLength,
  }: RaiseSwapRequestInput): SwapRequest {
    const trimmed = note?.trim() ?? '';
    if (trimmed.length < noteMinLength) {
      throw new SwapRequestReasonTooShortError({ minLength: noteMinLength });
    }
    if (trimmed.length > noteMaxLength) {
      throw new SwapRequestNoteTooLongError({ maxLength: noteMaxLength });
    }
    return new SwapRequest({
      id: crypto.randomUUID() as SwapRequestId,
      props: {
        churchId,
        assignmentId,
        status: 'open',
        note: trimmed,
        raisedBy,
        raisedAt: now(),
      },
    });
  }

  /** Closes an open request; only an undo of that close reopens it. */
  close({ status, closedBy, reply }: CloseSwapRequestInput): void {
    if (this._props.status !== 'open') throw new SwapRequestNotOpenError();
    this._props = {
      ...this._props,
      status,
      closedBy,
      reply,
      closedAt: now(),
    };
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get assignmentId(): AssignmentId {
    return this._props.assignmentId;
  }

  get status(): SwapRequestStatus {
    return this._props.status;
  }

  get note(): string | undefined {
    return this._props.note;
  }

  get reply(): string | undefined {
    return this._props.reply;
  }

  get raisedBy(): UserId {
    return this._props.raisedBy;
  }

  get raisedAt(): Instant {
    return this._props.raisedAt;
  }

  get closedBy(): UserId | undefined {
    return this._props.closedBy;
  }

  get closedAt(): Instant | undefined {
    return this._props.closedAt;
  }

  get lookingBy(): UserId | undefined {
    return this._props.lookingBy;
  }

  get lookingSince(): Instant | undefined {
    return this._props.lookingSince;
  }

  get lookingShared(): boolean {
    return this._props.lookingShared ?? false;
  }

  get undoWindow(): UndoWindow | undefined {
    return this._props.undoWindow;
  }

  get placedMessage(): string | undefined {
    return this._props.placedMessage;
  }

  get replacementVolunteerId(): VolunteerId | undefined {
    return this._props.replacementVolunteerId;
  }

  get coverRestore(): SwapRequestCoverRestore | undefined {
    return this._props.coverRestore;
  }

  get spot(): SwapRequestSpot | undefined {
    return this._props.spot;
  }
}
