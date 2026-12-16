// biome-ignore-all lint/suspicious/noExplicitAny: needed for type tests

import { describe, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { EventTimeBlockRepository } from '@/modules/core/domain/contracts/infrastructure/event-time-block.repository';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

describe('User Story 4: Transaction Context Type Safety', () => {
  it('should verify all mutation methods accept an optional TransactionContext', () => {
    // This is a compilation-only type test.
    // Wrap in a conditional block to avoid runtime calls on dummy stubs.
    if (Date.now() < 0) {
      const churchId = 'church-1' as ChurchId;
      const tx = {} as TransactionContext;

      // 1. UnavailableShiftRepository (unavailable shifts)
      const unavailableShiftRepo = {} as UnavailableShiftRepository;
      unavailableShiftRepo.replaceUnavailableShiftsForCheck({
        churchId,
        availabilityCheckId: 'check-1' as any,
        shiftIds: [],
        tx,
      });
      unavailableShiftRepo.listUnavailableShiftsByCheck({
        churchId,
        availabilityCheckId: 'check-1' as any,
        tx,
      });

      // 2. EventRepository
      const eventRepo = {} as EventRepository;
      eventRepo.create({ churchId, input: {} as any, tx });
      eventRepo.updateStatus({
        churchId,
        eventId: 'event-1' as EventId,
        input: { status: 'scheduled' },
        tx,
      });

      // 3. EventTimeBlockRepository
      const eventTimeBlockRepo = {} as EventTimeBlockRepository;
      eventTimeBlockRepo.create({ churchId, input: {} as any, tx });
      eventTimeBlockRepo.deleteByEvent({
        churchId,
        eventId: 'event-1' as EventId,
        tx,
      });

      // 4. AssignmentRepository
      const assignmentRepo = {} as AssignmentRepository;
      assignmentRepo.create({ churchId, input: {} as any, tx });
      assignmentRepo.updateStatus({
        churchId,
        assignmentId: 'assignment-1' as AssignmentId,
        input: {} as any,
        tx,
      });
      assignmentRepo.deleteByEvent({
        churchId,
        eventId: 'event-1' as EventId,
        tx,
      });

      // 5. AssignmentAuditRepository
      const auditRepo = {} as AssignmentAuditRepository;
      auditRepo.create({ churchId, input: {} as any, tx });
    }
  });
});
