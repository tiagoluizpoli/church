/**
 * Integration test runner: executes all repository contract suites
 * against concrete Drizzle implementations backed by a real PostgreSQL DB.
 *
 * Seed layout (stable IDs used by contract specs):
 *   church-1, church-2
 *   user-1, user-2
 *   ministry-1 (Adult Ministry, church-1), ministry-2 (Youth Ministry, church-1)
 *   volunteer-1 (user-1, church-1), volunteer-2 (user-2, church-1)
 *   role-1 (Usher, ministry-1), role-2 (Greeter, ministry-1)
 *   event-1 (draft, June 5), event-2 (published, June 4)
 *   event-time-block-1 (event-1 event time block), shift-requirement-1
 *   assignment-1 (pending, volunteer-1+event-time-block-1), assignment-2 (cancelled, volunteer-2+event-time-block-1)
 *   availability-1 (volunteer-1)
 *   audit-1, audit-2 (for assignment-1)
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seed, testDb, truncateAll, volunteerDashboardSeed } from './setup';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { runChurchRepositoryContractTests } from '@/tests/modules/core/domain/contracts/infrastructure/church.contract-spec';
import { runEventRepositoryContractTests } from '@/tests/modules/core/domain/contracts/infrastructure/event.contract-spec';
import { runEventTimeBlockRepositoryContractTests } from '@/tests/modules/core/domain/contracts/infrastructure/event-time-block.contract-spec';
import { runMinistryRepositoryContractTests } from '@/tests/modules/core/domain/contracts/infrastructure/ministry.contract-spec';
import { runRoleRepositoryContractTests } from '@/tests/modules/core/domain/contracts/infrastructure/role.contract-spec';
import { runVolunteerRepositoryContractTests } from '@/tests/modules/core/domain/contracts/infrastructure/volunteer.contract-spec';
import { runAssignmentRepositoryContractTests } from '@/tests/modules/scheduling/domain/contracts/infrastructure/assignment.contract-spec';
import { runAssignmentAuditRepositoryContractTests } from '@/tests/modules/scheduling/domain/contracts/infrastructure/assignment-audit.contract-spec';

runChurchRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleChurchRepository({ db: testDb });
  },
  async () => {
    await truncateAll();
  },
);

runMinistryRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleMinistryRepository({ db: testDb, reviewAnswers: [] });
  },
  async () => {
    await truncateAll();
  },
);

runRoleRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleRoleRepository({ db: testDb });
  },
  async () => {
    await truncateAll();
  },
);

runVolunteerRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleVolunteerRepository({ db: testDb });
  },
  async () => {
    await truncateAll();
  },
);

runEventRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleEventRepository({ db: testDb });
  },
  async () => {
    await truncateAll();
  },
);

runEventTimeBlockRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleEventTimeBlockRepository({ db: testDb });
  },
  async () => {
    await truncateAll();
  },
);

describe('DrizzleShiftRepository.listRequirementsByEventTimeBlocks', () => {
  beforeEach(async () => {
    await truncateAll();
    await seed();
  });

  afterEach(async () => {
    await truncateAll();
  });

  it('returns the seeded block its one requirement', async () => {
    const eventTimeBlockId = EventTimeBlockId.from(
      '77777777-7777-7777-7777-777777777771',
    );
    const requirements = await new DrizzleShiftRepository({
      db: testDb,
    }).listRequirementsByEventTimeBlocks({
      churchId: ChurchId.from(volunteerDashboardSeed.churchId),
      eventTimeBlockIds: [eventTimeBlockId],
    });
    expect(requirements.length).toBe(1);
    expect(requirements[0]?.eventTimeBlockId).toBe(eventTimeBlockId);
    expect(requirements[0]?.roleId).toBe(
      '55555555-5555-5555-5555-555555555551',
    );
  });

  it("returns nothing for another Church's id", async () => {
    const requirements = await new DrizzleShiftRepository({
      db: testDb,
    }).listRequirementsByEventTimeBlocks({
      churchId: ChurchId.from(crypto.randomUUID()),
      eventTimeBlockIds: [
        EventTimeBlockId.from('77777777-7777-7777-7777-777777777771'),
      ],
    });
    expect(requirements).toEqual([]);
  });
});

runAssignmentRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleAssignmentRepository({ db: testDb });
  },
  async () => {
    await truncateAll();
  },
);

runAssignmentAuditRepositoryContractTests(
  async () => {
    await truncateAll();
    await seed();
    return new DrizzleAssignmentAuditRepository({ db: testDb });
  },
  async () => {
    await truncateAll();
  },
);
