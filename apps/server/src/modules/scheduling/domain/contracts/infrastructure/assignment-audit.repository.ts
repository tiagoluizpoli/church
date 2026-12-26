import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { SoftConflictType } from '../../conflict/types';
import type {
  AssignmentAudit,
  AssignmentAuditAction,
} from '../../entities/assignment-audit';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface CreateAssignmentAuditInput {
  assignmentId: AssignmentId;
  actorId: UserId;
  action: AssignmentAuditAction;
  reason?: string;
  overrideConflictTypes?: SoftConflictType[];
  /** The wider act that produced this row, such as an Apply's key. */
  correlationId?: string;
}

/**
 * Enriched audit entry returned by listByEvent (with joined display fields).
 * A Person who deleted their account leaves the id and name null (spec #1545).
 */
export interface AssignmentAuditLogEntry {
  id: string;
  assignmentId: string;
  volunteerId: string | null;
  volunteerName: string | null;
  eventTimeBlockId: string;
  eventTimeBlockLabel: string;
  roleId: string;
  roleName: string;
  action: AssignmentAuditAction;
  reason: string | null;
  actorId: string | null;
  actorName: string | null;
  timestamp: Date;
}

export interface ListAuditByCycleInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface CreateAssignmentAuditRepositoryInput {
  churchId: ChurchId;
  input: CreateAssignmentAuditInput;
  tx?: TransactionContext;
}

export interface ListAuditByChurchInput {
  churchId: ChurchId;
  tx?: TransactionContext;
}

export interface ListAuditByActorInput {
  churchId: ChurchId;
  actorId: UserId;
  tx?: TransactionContext;
}

export interface ListAuditByEventInput {
  churchId: ChurchId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface HasAuditEntrySinceInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  since: Instant;
  tx?: TransactionContext;
}

export interface AssignmentAuditRepository {
  create(input: CreateAssignmentAuditRepositoryInput): Promise<AssignmentAudit>;

  /** Cycle-wide audit entries for one ministry's participations, church-isolated. */
  listByCycle(input: ListAuditByCycleInput): Promise<AssignmentAudit[]>;

  listByChurch(input: ListAuditByChurchInput): Promise<AssignmentAudit[]>;

  listByActor(input: ListAuditByActorInput): Promise<AssignmentAudit[]>;

  /**
   * List enriched audit entries for all assignments within an event,
   * joined with volunteer / event time block / role / actor display fields.
   */
  listByEvent(input: ListAuditByEventInput): Promise<AssignmentAuditLogEntry[]>;

  /** Whether the Assignment was changed (audited) after `since`, even if it is gone. */
  hasEntrySince(input: HasAuditEntrySinceInput): Promise<boolean>;
}
