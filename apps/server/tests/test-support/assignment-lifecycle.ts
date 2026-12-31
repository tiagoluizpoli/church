import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { EventTimeBlockRepository } from '@/modules/core/domain/contracts/infrastructure/event-time-block.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import {
  AssignmentFactsReader,
  AssignmentLifecycle,
} from '@/modules/scheduling/application/assignment-lifecycle';
import type {
  IAssignmentFactsReader,
  IAssignmentLifecycle,
} from '@/modules/scheduling/domain/contracts/application/assignment-lifecycle';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import { DrizzleUnavailableShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-unavailable-shift.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/**
 * The Assignment lifecycle and facts reader the composition root injects into
 * the scheduling managers, built the same way for tests.
 */

export interface AssignmentLifecycleRepositories {
  assignmentRepository: AssignmentRepository;
  auditRepository: AssignmentAuditRepository;
  swapRequestRepository: SwapRequestRepository;
  participationRepository: MinistryParticipationRepository;
  shiftRepository: ShiftRepository;
  eventRepository: EventRepository;
  eventTimeBlockRepository: EventTimeBlockRepository;
  volunteerRepository: VolunteerRepository;
  unavailableShiftRepository: UnavailableShiftRepository;
}

export interface AssignmentLifecycleParts {
  assignmentLifecycle: IAssignmentLifecycle;
  assignmentFactsReader: IAssignmentFactsReader;
}

/** From the given repositories, e.g. a suite's fakes. */
export function buildAssignmentLifecycle({
  assignmentRepository,
  auditRepository,
  swapRequestRepository,
  participationRepository,
  ...readers
}: AssignmentLifecycleRepositories): AssignmentLifecycleParts {
  return {
    assignmentLifecycle: new AssignmentLifecycle({
      assignmentRepository,
      auditRepository,
      swapRequestRepository,
      participationRepository,
    }),
    assignmentFactsReader: new AssignmentFactsReader({
      assignmentRepository,
      ...readers,
    }),
  };
}

export interface DrizzleAssignmentLifecycleInput {
  db: AnyDrizzleDb;
  /** Replaces a repository, e.g. to pause a write mid-transaction. */
  overrides?: Partial<AssignmentLifecycleRepositories>;
}

/** From Drizzle repositories on `db`. */
export function buildDrizzleAssignmentLifecycle({
  db,
  overrides,
}: DrizzleAssignmentLifecycleInput): AssignmentLifecycleParts {
  return buildAssignmentLifecycle({
    assignmentRepository: new DrizzleAssignmentRepository({ db }),
    auditRepository: new DrizzleAssignmentAuditRepository({ db }),
    swapRequestRepository: new DrizzleSwapRequestRepository({ db }),
    participationRepository: new DrizzleMinistryParticipationRepository({ db }),
    shiftRepository: new DrizzleShiftRepository({ db }),
    eventRepository: new DrizzleEventRepository({ db }),
    eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({ db }),
    volunteerRepository: new DrizzleVolunteerRepository({ db }),
    unavailableShiftRepository: new DrizzleUnavailableShiftRepository({ db }),
    ...overrides,
  });
}
