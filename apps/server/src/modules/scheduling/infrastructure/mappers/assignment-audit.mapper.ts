import { fromDate } from '@lunalabs/time';
import type { AssignmentId } from '../../domain/branded-ids/assignment-id';
import type {
  AssignmentAuditId,
  AssignmentAuditProps,
} from '../../domain/entities/assignment-audit';
import { AssignmentAudit } from '../../domain/entities/assignment-audit';
import type { AssignmentAuditRow } from './assignment-audit.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';

export function mapAssignmentAudit(row: AssignmentAuditRow): AssignmentAudit {
  const props: AssignmentAuditProps = {
    churchId: row.churchId as ChurchId,
    assignmentId: row.assignmentId as AssignmentId,
    actorId: row.actorId as UserId | null,
    action: row.action as AssignmentAuditProps['action'],
    reason: row.reason ?? undefined,
    occurredAt: fromDate({ date: row.timestamp }),
  };

  return new AssignmentAudit({ props, id: row.id as AssignmentAuditId });
}
