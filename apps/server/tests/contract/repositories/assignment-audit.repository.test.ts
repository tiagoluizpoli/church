// biome-ignore-all lint/suspicious/noExplicitAny: needed for test mocks

import { compareInstants, parseInstant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type {
  AssignmentAuditLogEntry,
  AssignmentAuditRepository,
  CreateAssignmentAuditRepositoryInput,
  HasAuditEntrySinceInput,
  ListAuditByActorInput,
  ListAuditByChurchInput,
  ListAuditByEventInput,
} from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';
import { AssignmentAudit } from '@/modules/scheduling/domain/entities/assignment-audit';
import { runAssignmentAuditRepositoryContractTests } from '@/tests/modules/scheduling/domain/contracts/infrastructure/assignment-audit.contract-spec';

class MockAssignmentAuditRepository implements AssignmentAuditRepository {
  private audits = new Map<string, AssignmentAudit>();
  private idCounter = 1;

  constructor() {
    const au1 = new AssignmentAudit({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        assignmentId: '99999999-9999-9999-9999-999999999991' as AssignmentId,
        actorId: '22222222-2222-2222-2222-222222222221' as UserId,
        action: 'created',
        occurredAt: parseInstant({ value: '2024-06-01T10:00:00Z' }),
      },
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1' as any,
    });
    const au2 = new AssignmentAudit({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        assignmentId: '99999999-9999-9999-9999-999999999991' as AssignmentId,
        actorId: '22222222-2222-2222-2222-222222222221' as UserId,
        action: 'status_change',
        occurredAt: parseInstant({ value: '2024-06-01T11:00:00Z' }),
      },
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2' as any,
    });

    this.audits.set(au1.id, au1);
    this.audits.set(au2.id, au2);
  }

  async create({
    churchId,
    input,
  }: CreateAssignmentAuditRepositoryInput): Promise<AssignmentAudit> {
    const id = `audit-gen-${this.idCounter++}` as any;
    const au = new AssignmentAudit({
      props: {
        churchId,
        assignmentId: input.assignmentId,
        actorId: input.actorId,
        action: input.action,
        reason: input.reason,
        overrideConflictTypes: input.overrideConflictTypes,
      },
      id,
    });
    this.audits.set(au.id, au);
    return au;
  }

  async listByChurch({
    churchId,
  }: ListAuditByChurchInput): Promise<AssignmentAudit[]> {
    return Array.from(this.audits.values())
      .filter((au) => au.churchId === churchId)
      .sort((a, b) =>
        compareInstants({ left: b.occurredAt, right: a.occurredAt }),
      );
  }

  async listByActor({
    churchId,
    actorId,
  }: ListAuditByActorInput): Promise<AssignmentAudit[]> {
    return Array.from(this.audits.values())
      .filter((au) => au.churchId === churchId && au.actorId === actorId)
      .sort((a, b) =>
        compareInstants({ left: b.occurredAt, right: a.occurredAt }),
      );
  }

  async listByCycle(): Promise<AssignmentAudit[]> {
    return [];
  }

  async listByEvent(
    _input: ListAuditByEventInput,
  ): Promise<AssignmentAuditLogEntry[]> {
    return [];
  }

  async hasEntrySince({
    churchId,
    assignmentId,
    since,
  }: HasAuditEntrySinceInput): Promise<boolean> {
    return Array.from(this.audits.values()).some(
      (au) =>
        au.churchId === churchId &&
        au.assignmentId === assignmentId &&
        compareInstants({ left: au.occurredAt, right: since }) > 0,
    );
  }
}

runAssignmentAuditRepositoryContractTests(
  async () => new MockAssignmentAuditRepository(),
  async () => {},
);
