// biome-ignore-all lint/suspicious/noExplicitAny: needed for test mocks

import { describe, expect, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

describe('User Story 4: UnitOfWork Integration', () => {
  it('should run a callback within a transaction context and allow repositories to share the transaction context', async () => {
    // 1. Define a Mock UnitOfWork
    const mockTxContext = {} as TransactionContext;

    const mockUnitOfWork: UnitOfWork = {
      async run<T>(fn: (tx: TransactionContext) => Promise<T>): Promise<T> {
        // Run the callback passing the transaction context
        return fn(mockTxContext);
      },
      async runWith({ work }) {
        return this.run(work);
      },
    };

    // 2. Define Mock repositories that keep track of the transaction context they received
    const txRecords: TransactionContext[] = [];

    const mockAssignmentRepo: Partial<AssignmentRepository> = {
      async updateStatus({ tx }) {
        if (tx) {
          txRecords.push(tx);
        }
      },
    };

    const mockAuditRepo: Partial<AssignmentAuditRepository> = {
      async create({ tx }) {
        if (tx) {
          txRecords.push(tx);
        }
        return { id: 'audit-gen' } as any;
      },
    };

    // 3. Execute the workflow inside the UnitOfWork block
    const churchId = 'church-1' as ChurchId;
    const assignmentId = 'assignment-1' as AssignmentId;

    await mockUnitOfWork.run(async (tx) => {
      // Both operations share the same transaction context
      await mockAssignmentRepo.updateStatus?.({
        churchId,
        assignmentId,
        input: { status: 'pending' },
        tx,
      });
      await mockAuditRepo.create?.({
        churchId,
        input: {
          assignmentId,
          actorId: 'user-1' as any,
          action: 'status_change',
          reason: 'Confirmed by user',
        },
        tx,
      });
    });

    // 4. Verify that both repository operations received the correct transaction context
    expect(txRecords.length).toBe(2);
    expect(txRecords[0]).toBe(mockTxContext);
    expect(txRecords[1]).toBe(mockTxContext);
  });
});
