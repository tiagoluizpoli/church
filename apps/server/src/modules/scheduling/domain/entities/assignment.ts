import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import { type Instant, now, toDate } from '@lunalabs/time';
import type { AssignmentId } from '../branded-ids/assignment-id';
import type { MinistryParticipationId } from '../branded-ids/ministry-participation-id';
import type { ShiftId } from '../branded-ids/shift-id';
import type { ShiftRequirementId } from '../branded-ids/shift-requirement-id';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

export const ASSIGNMENT_STATUS_OPTIONS = [
  'draft',
  'pending',
  'cancelled',
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUS_OPTIONS)[number];
/** Statuses that hold a seat: the Assignment is live, not cancelled. */
export const ACTIVE_ASSIGNMENT_STATUSES = ['draft', 'pending'] as const;
export type ActiveAssignmentStatus =
  (typeof ACTIVE_ASSIGNMENT_STATUSES)[number];

export function isActiveAssignmentStatus(
  status: AssignmentStatus,
): status is ActiveAssignmentStatus {
  return (ACTIVE_ASSIGNMENT_STATUSES as readonly AssignmentStatus[]).includes(
    status,
  );
}

/** The active statuses that put a Volunteer on the published Schedule. */
export const PUBLISHED_ASSIGNMENT_STATUSES = ['pending'] as const;

export interface AssignmentProps {
  churchId: ChurchId;
  eventTimeBlockId: EventTimeBlockId;
  participationId?: MinistryParticipationId;
  shiftId?: ShiftId;
  /** Null once the Volunteer's Person deleted their account (spec #1545): the place stays filled. */
  volunteerId: VolunteerId | null;
  roleId: RoleId;
  shiftRequirementId: ShiftRequirementId;
  status: AssignmentStatus;
  reason?: string;
  assignedAt: Instant;
  assignedBy?: UserId;
}

export interface AssignmentInput {
  props: Omit<LooseProps<AssignmentProps>, 'status' | 'assignedAt'> &
    Partial<Pick<LooseProps<AssignmentProps>, 'status' | 'assignedAt'>>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class Assignment extends Entity<AssignmentProps, AssignmentId> {
  constructor({ props, id, createdAt, updatedAt }: AssignmentInput) {
    super({
      props: {
        ...props,
        status: props.status ?? 'draft',
        assignedAt: props.assignedAt ?? now(),
      } as unknown as AssignmentProps,
      id: id as AssignmentId,
      createdAt,
      updatedAt,
    });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get eventTimeBlockId(): EventTimeBlockId {
    return this._props.eventTimeBlockId;
  }

  get participationId(): MinistryParticipationId | undefined {
    return this._props.participationId;
  }

  get shiftId(): ShiftId | undefined {
    return this._props.shiftId;
  }

  get volunteerId(): VolunteerId | null {
    return this._props.volunteerId;
  }

  get roleId(): RoleId {
    return this._props.roleId;
  }

  get shiftRequirementId(): ShiftRequirementId {
    return this._props.shiftRequirementId;
  }

  get status(): AssignmentStatus {
    return this._props.status;
  }

  get reason(): string | undefined {
    return this._props.reason;
  }

  get assignedAt(): Instant {
    return this._props.assignedAt;
  }

  get assignedBy(): UserId | undefined {
    return this._props.assignedBy;
  }

  public markAsPending(): void {
    this._props.status = 'pending';
    this._updatedAt = toDate({ instant: now() });
  }

  public cancel(): void {
    this._props.status = 'cancelled';
    this._updatedAt = toDate({ instant: now() });
  }
}
