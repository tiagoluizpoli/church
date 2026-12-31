import {
  type BrandedId,
  Entity,
  type LooseProps,
} from '@lunalabs/building-blocks';
import { type Instant, now } from '@lunalabs/time';
import type { AssignmentId } from '../branded-ids/assignment-id';
import type { SoftConflictType } from '../conflict/types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';

export type AssignmentAuditId = BrandedId<'AssignmentAuditId'>;

export const ASSIGNMENT_AUDIT_ACTION_OPTIONS = [
  'created',
  'updated',
  'deleted',
  'status_change',
  'event_published',
  'event_cancelled',
] as const;
export type AssignmentAuditAction =
  (typeof ASSIGNMENT_AUDIT_ACTION_OPTIONS)[number];

export interface AssignmentAuditProps {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  /** Null once the actor deleted their account (spec #1545). */
  actorId: UserId | null;
  action: AssignmentAuditAction;
  reason?: string;
  occurredAt: Instant;
  overrideConflictTypes?: SoftConflictType[];
}

export interface AssignmentAuditInput {
  props: Omit<LooseProps<AssignmentAuditProps>, 'occurredAt'> &
    Partial<Pick<LooseProps<AssignmentAuditProps>, 'occurredAt'>>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class AssignmentAudit extends Entity<
  AssignmentAuditProps,
  AssignmentAuditId
> {
  constructor({ props, id, createdAt, updatedAt }: AssignmentAuditInput) {
    super({
      props: {
        ...props,
        occurredAt: props.occurredAt ?? now(),
      } as unknown as AssignmentAuditProps,
      id: id as AssignmentAuditId,
      createdAt,
      updatedAt,
    });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get assignmentId(): AssignmentId {
    return this._props.assignmentId;
  }

  get actorId(): UserId | null {
    return this._props.actorId;
  }

  get action(): AssignmentAuditAction {
    return this._props.action;
  }

  get reason(): string | undefined {
    return this._props.reason;
  }

  get overrideConflictTypes(): SoftConflictType[] | undefined {
    return this._props.overrideConflictTypes;
  }

  get occurredAt(): Instant {
    return this._props.occurredAt;
  }
}
