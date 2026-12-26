import { describe, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';

describe('User Story 3: Branded IDs Isolation Type Safety', () => {
  it('should prevent cross-entity ID swapping between different branded types', () => {
    // This test verifies that branded types (e.g., AssignmentId vs VolunteerId) cannot be swapped.
    // If the type safety is breached, removing `@ts-expect-error` will compile without errors.
    // Wrap in a conditional block to avoid runtime calls on the dummy stub.
    if (Date.now() < 0) {
      const churchId = 'church-1' as ChurchId;
      const volunteerId = 'volunteer-1' as VolunteerId;
      const assignmentId = 'assignment-1' as AssignmentId;

      const assignmentRepo = {} as AssignmentRepository;

      // Normal invocation should compile
      assignmentRepo.getById({ churchId, assignmentId });

      // Swapping IDs should cause compile-time error
      // @ts-expect-error - Expected AssignmentId, but got VolunteerId
      assignmentRepo.getById({ churchId, assignmentId: volunteerId });

      // Swapping IDs should cause compile-time error
      // @ts-expect-error - Expected AssignmentId, but got ChurchId
      assignmentRepo.getById({ churchId, assignmentId: churchId });
    }
  });
});
