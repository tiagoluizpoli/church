import {
  assignment as assignmentTable,
  ministryMembership as ministryMembershipTable,
  ministryParticipation,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, parseInstant, setTestClock } from '@lunalabs/time';
import { and, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { HasMembershipInMinistryInput } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleSectorRepository } from '@/modules/core/infrastructure/repositories/drizzle-sector.repository';
import { DrizzleUsuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-usually-serves.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DbAssignmentManager } from '@/modules/scheduling/application/db-assignment-manager';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { ShiftRequirementId } from '@/modules/scheduling/domain/branded-ids/shift-requirement-id';
import { HardConstraintError } from '@/modules/scheduling/domain/conflict/errors/hard-constraint-error';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleAssignmentProposalApplicationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-proposal-application.repository';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import { DrizzleUnavailableShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-unavailable-shift.repository';
import { DrizzleUsualSetupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-usual-setup.repository';
import { buildRole, buildSector } from '@/seeds/builders/ministry';
import {
  buildAssignedShift,
  buildAssignment,
  buildAssignmentAudit,
  buildEventTimeBlock,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildRoleQualification,
  buildVolunteerWithMembership,
} from '@/seeds/builders/volunteer';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleTransactionContext } from '@/shared/infrastructure/repositories/drizzle-transaction-context';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  schedulingTestPool,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';
import { createChurchNotificationsSpy } from '@/tests/test-support/church-notifications-spy';
import {
  buildParticipationModules,
  type ParticipationModules,
} from '@/tests/test-support/participation-modules';
import {
  createSchedulePublishedNoticesFake,
  createSwapRequestCoverNoticesFake,
} from '@/tests/test-support/swap-request-cover-notices';

function createParticipationModules(): ParticipationModules {
  const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });
  return buildParticipationModules({
    ministrySchedulingSettingsRepository:
      new DrizzleMinistrySchedulingSettingsRepository({ db: schedulingTestDb }),
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({
      db: schedulingTestDb,
    }),
    participationRepository: new DrizzleMinistryParticipationRepository({
      db: schedulingTestDb,
    }),
    shiftRepository: new DrizzleShiftRepository({ db: schedulingTestDb }),
    eventRepository: new DrizzlePlanningEventRepository({
      db: schedulingTestDb,
    }),
    assignmentRepository: new DrizzleAssignmentRepository({
      db: schedulingTestDb,
    }),
    assignmentLifecycle: buildDrizzleAssignmentLifecycle({
      db: schedulingTestDb,
    }).assignmentLifecycle,
    proposalApplicationRepository:
      new DrizzleAssignmentProposalApplicationRepository({
        db: schedulingTestDb,
      }),
    unavailableShiftRepository: new DrizzleUnavailableShiftRepository({
      db: schedulingTestDb,
    }),
    eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({
      db: schedulingTestDb,
    }),
    volunteerRepository: new DrizzleVolunteerRepository({
      db: schedulingTestDb,
    }),
    ministryRepository: new DrizzleMinistryRepository({
      db: schedulingTestDb,
      reviewAnswers: [],
    }),
    usualSetupRepository: new DrizzleUsualSetupRepository({
      db: schedulingTestDb,
    }),
    usuallyServesRepository: new DrizzleUsuallyServesRepository({
      db: schedulingTestDb,
    }),
    actuallyServesRepository: new DrizzleActuallyServesRepository({
      db: schedulingTestDb,
    }),
    cycleRepository: new DrizzleCycleRepository({ db: schedulingTestDb }),
    eventTemplateRepository: new DrizzleEventTemplateRepository({
      db: schedulingTestDb,
    }),
    roleRepository: new DrizzleRoleRepository({ db: schedulingTestDb }),
    sectorRepository: new DrizzleSectorRepository({ db: schedulingTestDb }),
    notifications: createChurchNotificationsSpy(),
    churchRepository: new DrizzleChurchRepository({ db: schedulingTestDb }),
    swapRequestRepo: new DrizzleSwapRequestRepository({ db: schedulingTestDb }),
    staffingSeeder: {} as never,
    unitOfWork,
  });
}

function createAssignmentManager(input?: {
  volunteerRepository?: DrizzleVolunteerRepository;
}): DbAssignmentManager {
  const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });
  return new DbAssignmentManager({
    assignmentRepo: new DrizzleAssignmentRepository({ db: schedulingTestDb }),
    auditRepo: new DrizzleAssignmentAuditRepository({ db: schedulingTestDb }),
    shiftRepository: new DrizzleShiftRepository({ db: schedulingTestDb }),
    participationRepository: new DrizzleMinistryParticipationRepository({
      db: schedulingTestDb,
    }),
    cycleRepository: new DrizzleCycleRepository({ db: schedulingTestDb }),
    ...buildDrizzleAssignmentLifecycle({
      db: schedulingTestDb,
      overrides: input?.volunteerRepository && {
        volunteerRepository: input.volunteerRepository,
      },
    }),
    swapRequestCoverNotices: createSwapRequestCoverNoticesFake(),
    schedulePublishedNotices: createSchedulePublishedNoticesFake(),
    unitOfWork,
  });
}

interface SeedShiftInput {
  churchId: string;
  participationId: string;
  eventTimeBlockId: string;
  startTime: Date;
  endTime: Date;
}

async function seedShift(input: SeedShiftInput): Promise<string> {
  const shiftRow = await buildShift({
    db: schedulingTestDb,
    churchId: input.churchId,
    participationId: input.participationId,
    eventTimeBlockId: input.eventTimeBlockId,
    start: fromDate({ date: input.startTime }),
    end: fromDate({ date: input.endTime }),
  });
  return shiftRow.id;
}

interface SeedRequirementInput {
  churchId: string;
  ministryId: string;
  participationId: string;
  shiftId: string;
}

async function seedRoleRequirement(
  input: SeedRequirementInput,
): Promise<{ roleId: string; shiftRequirementId: string }> {
  const greeter = await buildRole({
    db: schedulingTestDb,
    churchId: input.churchId,
    ministryId: input.ministryId,
    name: 'Greeter',
  });
  const stage = await buildSector({
    db: schedulingTestDb,
    churchId: input.churchId,
    ministryId: input.ministryId,
    name: 'Geral',
  });
  const requirement = await buildShiftRequirement({
    db: schedulingTestDb,
    churchId: input.churchId,
    participationId: input.participationId,
    shiftId: input.shiftId,
    roleId: greeter.id,
    sectorId: stage.id,
    peopleNeeded: 2,
  });
  return { roleId: greeter.id, shiftRequirementId: requirement.id };
}

interface SeedQualificationInput {
  churchId: string;
  ministryId: string;
  volunteerId: string;
  roleId: string;
}

/** Grants a real `ministry_membership_role` row for the member's membership. */
async function seedRoleQualification(
  input: SeedQualificationInput,
): Promise<void> {
  const membership = await schedulingTestDb
    .select({ id: ministryMembershipTable.id })
    .from(ministryMembershipTable)
    .where(
      and(
        eq(ministryMembershipTable.churchId, input.churchId),
        eq(ministryMembershipTable.ministryId, input.ministryId),
        eq(ministryMembershipTable.volunteerId, input.volunteerId),
      ),
    );
  const membershipId = membership[0]?.id;
  if (!membershipId) {
    throw new Error('No membership to qualify');
  }
  await buildRoleQualification({
    db: schedulingTestDb,
    churchId: input.churchId,
    ministryMembershipId: membershipId,
    roleId: input.roleId,
  });
}

interface SeedUnqualifiedMemberInput {
  churchId: string;
  ministryId: string;
  name: string;
  email: string;
}

interface SeedUnqualifiedMemberResult {
  volunteerId: string;
}

/**
 * Seeds an active ministry member who holds no `ministry_membership_role`
 * row at all — membership alone must not confer qualification for any role.
 */
async function seedUnqualifiedMember(
  input: SeedUnqualifiedMemberInput,
): Promise<SeedUnqualifiedMemberResult> {
  const { volunteer } = await buildVolunteerWithMembership({
    db: schedulingTestDb,
    churchId: input.churchId,
    ministryId: input.ministryId,
    name: input.name,
    email: input.email,
  });

  return { volunteerId: volunteer.id };
}

beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-08-01T00:00:00.000Z' }),
  });
});

const CYCLE_START = new Date('2026-08-01T00:00:00.000Z');
const CYCLE_END = new Date('2026-09-01T00:00:00.000Z');
const EVENT_START = new Date('2026-08-02T12:00:00.000Z');
const EVENT_END = new Date('2026-08-02T15:00:00.000Z');
const ASSIGN_LOCK_WAIT_TIMEOUT_MS = 10_000;
const LOCK_WAIT_POLL_INTERVAL_MS = 10;

interface LockedAssignQueryRow {
  isBlocked: boolean;
}

interface AssignLockObserverInput {
  assignBackendPid: number;
  sweepBackendPid: number;
}

class AssignTrackingVolunteerRepository extends DrizzleVolunteerRepository {
  constructor(
    private readonly onAssignBackendPid: (backendPid: number) => void,
  ) {
    super({ db: schedulingTestDb });
  }

  override async hasMembershipInMinistry({
    churchId,
    volunteerId,
    ministryId,
    tx,
  }: HasMembershipInMinistryInput): Promise<boolean> {
    if (!(tx instanceof DrizzleTransactionContext)) {
      throw new Error('Assign membership check did not receive a transaction');
    }
    const result = await tx.tx.execute(
      sql`SELECT pg_backend_pid() AS "backendPid"`,
    );
    this.onAssignBackendPid(readBackendPid(result));
    return super.hasMembershipInMinistry({
      churchId,
      volunteerId,
      ministryId,
      tx,
    });
  }
}

function readBackendPid(result: { rows: Record<string, unknown>[] }): number {
  const backendPid = result.rows[0]?.backendPid;
  if (typeof backendPid !== 'number') {
    throw new Error('Could not identify the transaction backend');
  }
  return backendPid;
}

async function waitForAssignMembershipLock(
  input: AssignLockObserverInput,
): Promise<void> {
  const deadline = Date.now() + ASSIGN_LOCK_WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const { rows } = await schedulingTestPool.query<LockedAssignQueryRow>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM pg_stat_activity activity
        WHERE activity.pid = $1
          AND activity.state = 'active'
          AND activity.wait_event_type = 'Lock'
          AND $2 = ANY(pg_blocking_pids(activity.pid))
      ) AS "isBlocked"
    `,
      [input.assignBackendPid, input.sweepBackendPid],
    );
    if (rows[0]?.isBlocked) {
      return;
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, LOCK_WAIT_POLL_INTERVAL_MS);
    });
  }
  throw new Error(
    'Assign membership query did not block on the transfer sweep within 10 seconds',
  );
}

describe('DbScheduleBuilderReader.getCycleBuilderData (R1 integration)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('returns a uniform event→event time block→shift shape with assignments [] for a zero-assignment shift', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Builder Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: EVENT_START,
      endTime: EVENT_END,
    });
    await seedRoleRequirement({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      participationId: graph.participation.id,
      shiftId,
    });

    const manager = createParticipationModules();
    const view = await manager.scheduleBuilderReader.getCycleBuilderData({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryAId),
      userId: UserId.from(seed.adminUserId),
    });

    expect(view.events).toHaveLength(1);
    const [eventView] = view.events;
    expect(eventView?.event.id).toBe(graph.event.id);
    const shiftView = eventView?.eventTimeBlocks
      .flatMap((eventTimeBlock) => eventTimeBlock.shifts)
      .find((shift) => (shift.shift.id as string) === shiftId);
    expect(shiftView).toBeDefined();
    expect(shiftView?.assignments).toEqual([]);
    expect(shiftView?.requirements).toHaveLength(1);
    expect(Array.isArray(shiftView?.eligibleVolunteers)).toBe(true);
    expect(view.roles).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'Greeter' })]),
    );
  });

  it('carries each eligible volunteer\u2019s qualified role ids (023 phase 6)', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Qualification Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: EVENT_START,
      endTime: EVENT_END,
    });
    const { roleId } = await seedRoleRequirement({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      participationId: graph.participation.id,
      shiftId,
    });
    await seedRoleQualification({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
      roleId,
    });

    const manager = createParticipationModules();
    const view = await manager.scheduleBuilderReader.getCycleBuilderData({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryAId),
      userId: UserId.from(seed.adminUserId),
    });

    const shiftView = view.events
      .flatMap((eventView) => eventView.eventTimeBlocks)
      .flatMap((eventTimeBlock) => eventTimeBlock.shifts)
      .find((shift) => (shift.shift.id as string) === shiftId);
    const eligible = shiftView?.eligibleVolunteers.find(
      (volunteer) =>
        (volunteer.volunteerId as string) === seed.adminVolunteerId,
    );

    // The member is only a candidate because of the qualification row, so the
    // payload must also say which role earned them the place.
    expect(eligible).toBeDefined();
    expect(eligible?.qualifiedRoleIds).toEqual([roleId]);
    // seedSchedulingPhase3Base seeds the admin volunteer's ministry
    // membership with ministryAccessLevel 'leader' — the eligible-volunteer
    // view must carry that through so the builder can badge the Leader.
    expect(eligible?.ministryAccessLevel).toBe('leader');
  });

  it('gives each eligible volunteer the latest service before the Shift as lastServedAt', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Last served Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const at = (time: string) =>
      fromDate({ date: new Date(`2026-08-02T${time}:00.000Z`) });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-08-02T14:00:00.000Z'),
      endTime: new Date('2026-08-02T14:30:00.000Z'),
    });
    const { roleId } = await seedRoleRequirement({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      participationId: graph.participation.id,
      shiftId,
    });
    await seedRoleQualification({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
      roleId,
    });
    // Served at 13:00 and 12:00 before the Shift, and at 14:30 after it.
    for (const [start, end] of [
      ['13:00', '13:30'],
      ['14:30', '15:00'],
      ['12:00', '12:30'],
    ] as const) {
      await buildAssignedShift({
        db: schedulingTestDb,
        churchId: seed.churchAId,
        eventId: graph.event.id,
        participationId: graph.participation.id,
        volunteerId: seed.adminVolunteerId,
        roleId,
        start: at(start),
        end: at(end),
        status: 'pending',
      });
    }

    const manager = createParticipationModules();
    const lastServedAsOf = async (instant: string) => {
      setTestClock({ instant: parseInstant({ value: instant }) });
      const view = await manager.scheduleBuilderReader.getCycleBuilderData({
        churchId: ChurchId.from(seed.churchAId),
        cycleId: CycleId.from(cycle.id),
        ministryId: MinistryId.from(seed.ministryAId),
        userId: UserId.from(seed.adminUserId),
      });
      return view.events
        .flatMap((eventView) => eventView.eventTimeBlocks)
        .flatMap((eventTimeBlock) => eventTimeBlock.shifts)
        .find((shift) => (shift.shift.id as string) === shiftId)
        ?.eligibleVolunteers.find(
          (volunteer) =>
            (volunteer.volunteerId as string) === seed.adminVolunteerId,
        )?.lastServedAt;
    };

    // Nothing ahead counts, nor the Shift still running.
    expect(await lastServedAsOf('2026-08-01T00:00:00.000Z')).toBeUndefined();
    expect(await lastServedAsOf('2026-08-02T13:15:00.000Z')).toEqual(
      at('12:00'),
    );
    expect(await lastServedAsOf('2026-08-03T00:00:00.000Z')).toEqual(
      at('13:00'),
    );
  });

  it('returns the same builder shape for a published participation shift', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Published Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Published Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: EVENT_START,
      endTime: EVENT_END,
    });
    await new DrizzleMinistryParticipationRepository({
      db: schedulingTestDb,
    }).updateState({
      churchId: ChurchId.from(seed.churchAId),
      participationId: MinistryParticipationId.from(graph.participation.id),
      state: 'published',
    });

    const manager = createParticipationModules();
    const view = await manager.scheduleBuilderReader.getCycleBuilderData({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryAId),
      userId: UserId.from(seed.adminUserId),
    });

    const shiftView = view.events
      .flatMap((event) => event.eventTimeBlocks)
      .flatMap((eventTimeBlock) => eventTimeBlock.shifts)
      .find((shift) => (shift.shift.id as string) === shiftId);
    expect(Array.isArray(shiftView?.eligibleVolunteers)).toBe(true);
  });

  it('church isolation: church B cannot read church A cycle builder data (R8)', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Isolated Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Church A Service',
      start: EVENT_START,
      end: EVENT_END,
    });

    const manager = createParticipationModules();
    await expect(
      manager.scheduleBuilderReader.getCycleBuilderData({
        churchId: ChurchId.from(seed.churchBId),
        cycleId: CycleId.from(cycle.id),
        ministryId: MinistryId.from(seed.ministryBId),
        userId: UserId.from(seed.adminUserId),
      }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe('Ministry-scoped role qualification gating (H4 regression)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('excludes an unqualified ministry member and refuses their assignment', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Qualification Gate Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: EVENT_START,
      endTime: EVENT_END,
    });
    const { shiftRequirementId } = await seedRoleRequirement({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      participationId: graph.participation.id,
      shiftId,
    });

    // Active ministry member with no `ministry_membership_role` row for
    // `roleId` — membership alone must not confer candidacy.
    const unqualified = await seedUnqualifiedMember({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Unqualified Member',
      email: 'unqualified-h4@test.com',
    });

    const participationModules = createParticipationModules();
    const view =
      await participationModules.scheduleBuilderReader.getCycleBuilderData({
        churchId: ChurchId.from(seed.churchAId),
        cycleId: CycleId.from(cycle.id),
        ministryId: MinistryId.from(seed.ministryAId),
        userId: UserId.from(seed.adminUserId),
      });

    const shiftView = view.events
      .flatMap((eventView) => eventView.eventTimeBlocks)
      .flatMap((eventTimeBlock) => eventTimeBlock.shifts)
      .find((shift) => (shift.shift.id as string) === shiftId);
    expect(shiftView).toBeDefined();
    expect(
      shiftView?.eligibleVolunteers.some(
        (volunteer) =>
          (volunteer.volunteerId as string) === unqualified.volunteerId,
      ),
    ).toBe(false);

    const assignmentManager = createAssignmentManager();
    await expect(
      assignmentManager.createParticipationAssignment({
        churchId: ChurchId.from(seed.churchAId),
        shiftId: ShiftId.from(shiftId),
        volunteerId: VolunteerId.from(unqualified.volunteerId),
        shiftRequirementId: ShiftRequirementId.from({
          raw: shiftRequirementId,
        }),
        actorId: UserId.from(seed.adminUserId),
      }),
    ).rejects.toMatchObject({
      code: 'HARD_CONSTRAINT_VIOLATION',
      reason: 'NOT_QUALIFIED',
    });
  });

  it('offers no eligible Volunteers for a Shift with no requirements, on both reads', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'No Requirements Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: EVENT_START,
      endTime: EVENT_END,
    });
    await seedUnqualifiedMember({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Role-less Member',
      email: 'role-less-731@test.com',
    });
    const manager = createParticipationModules();

    const publicRead =
      await manager.scheduleBuilderReader.listEligibleVolunteers({
        churchId: ChurchId.from(seed.churchAId),
        shiftId: ShiftId.from(shiftId),
      });
    const view = await manager.scheduleBuilderReader.getCycleBuilderData({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryAId),
      userId: UserId.from(seed.adminUserId),
    });

    expect(publicRead).toEqual([]);
    const shiftView = view.events
      .flatMap((eventView) => eventView.eventTimeBlocks)
      .flatMap((eventTimeBlock) => eventTimeBlock.shifts)
      .find((shift) => (shift.shift.id as string) === shiftId);
    expect(shiftView).toBeDefined();
    expect(shiftView?.eligibleVolunteers).toEqual([]);
  });
});

describe('DbAssignmentManager.createParticipationAssignment membership race (issue #61)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('does not commit an assignment after the transfer sweep has passed the membership', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Membership Lock Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Membership Lock Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: EVENT_START,
      endTime: EVENT_END,
    });
    const { roleId, shiftRequirementId } = await seedRoleRequirement({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      participationId: graph.participation.id,
      shiftId,
    });
    await seedRoleQualification({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
      roleId,
    });
    const [membership] = await schedulingTestDb
      .select({ id: ministryMembershipTable.id })
      .from(ministryMembershipTable)
      .where(
        and(
          eq(ministryMembershipTable.churchId, seed.churchAId),
          eq(ministryMembershipTable.ministryId, seed.ministryAId),
          eq(ministryMembershipTable.volunteerId, seed.adminVolunteerId),
        ),
      );
    if (!membership) {
      throw new Error('Active ministry membership was not seeded');
    }

    let releaseSweep: (() => void) | undefined;
    const sweepPaused = new Promise<void>((resolve) => {
      releaseSweep = resolve;
    });
    let signalUpdateIssued: () => void;
    const updateIssued = new Promise<void>((resolve) => {
      signalUpdateIssued = resolve;
    });
    let signalSweepBackendPid: (backendPid: number) => void;
    const sweepBackendPid = new Promise<number>((resolve) => {
      signalSweepBackendPid = resolve;
    });
    const sweepPromise = (schedulingTestDb as AnyDrizzleDb).transaction(
      async (tx) => {
        const result = await tx.execute(
          sql`SELECT pg_backend_pid() AS "backendPid"`,
        );
        signalSweepBackendPid(readBackendPid(result));
        await tx
          .update(ministryMembershipTable)
          .set({ status: 'inactive' })
          .where(eq(ministryMembershipTable.id, membership.id));
        signalUpdateIssued();
        await sweepPaused;
      },
    );

    await updateIssued;
    let signalAssignBackendPid: (backendPid: number) => void = () => {
      throw new Error('Assign backend observer was not initialized');
    };
    const assignBackendPid = new Promise<number>((resolve) => {
      signalAssignBackendPid = resolve;
    });
    const assignmentManager = createAssignmentManager({
      volunteerRepository: new AssignTrackingVolunteerRepository(
        signalAssignBackendPid,
      ),
    });
    const assignPromise = assignmentManager
      .createParticipationAssignment({
        churchId: ChurchId.from(seed.churchAId),
        shiftId: ShiftId.from(shiftId),
        volunteerId: VolunteerId.from(seed.adminVolunteerId),
        shiftRequirementId: ShiftRequirementId.from({
          raw: shiftRequirementId,
        }),
        actorId: UserId.from(seed.adminUserId),
      })
      .then(
        (result) => ({ ok: true as const, result }),
        (error: unknown) => ({ ok: false as const, error }),
      );

    const [sweepPid, assignPid] = await Promise.all([
      sweepBackendPid,
      assignBackendPid,
    ]);
    let lockWaitError: unknown;
    try {
      await waitForAssignMembershipLock({
        assignBackendPid: assignPid,
        sweepBackendPid: sweepPid,
      });
    } catch (error) {
      lockWaitError = error;
    }
    if (!releaseSweep) {
      throw new Error('Transfer sweep pause was not initialized');
    }
    releaseSweep();
    await sweepPromise;
    const assignOutcome = await assignPromise;

    if (lockWaitError) {
      throw lockWaitError;
    }
    expect(assignOutcome.ok).toBe(false);
    if (assignOutcome.ok) {
      return;
    }
    expect(assignOutcome.error).toBeInstanceOf(HardConstraintError);
    expect((assignOutcome.error as HardConstraintError).reason).toBe(
      'NOT_IN_MINISTRY',
    );
    const assignments = await schedulingTestDb
      .select({ id: assignmentTable.id })
      .from(assignmentTable)
      .where(eq(assignmentTable.volunteerId, seed.adminVolunteerId));
    expect(assignments).toHaveLength(0);
  });
});

interface SeedPublishableInput {
  churchId: string;
  ministryId: string;
  cycleName: string;
  volunteerId: string;
}

async function seedAssignCycleBelowFull(input: SeedPublishableInput) {
  const cycle = await createSchedulingPhase3Cycle({
    churchId: input.churchId,
    name: input.cycleName,
    startDate: CYCLE_START,
    endDate: CYCLE_END,
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId: input.churchId,
    cycleId: cycle.id,
    ministryId: input.ministryId,
    title: 'Publishable Service',
    start: EVENT_START,
    end: EVENT_END,
  });
  const shiftId = await seedShift({
    churchId: input.churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: EVENT_START,
    endTime: EVENT_END,
  });
  // One assignment against two places leaves the Schedule below full.
  const { roleId, shiftRequirementId } = await seedRoleRequirement({
    churchId: input.churchId,
    ministryId: input.ministryId,
    participationId: graph.participation.id,
    shiftId,
  });
  await buildAssignment({
    db: schedulingTestDb,
    churchId: input.churchId,
    participationId: graph.participation.id,
    shiftId,
    shiftRequirementId,
    volunteerId: input.volunteerId,
    roleId,
    status: 'pending',
  });
  // Move the participation into a publishable state.
  await schedulingTestDb
    .update(ministryParticipation)
    .set({ state: 'assigning' })
    .where(eq(ministryParticipation.id, graph.participation.id));

  return { cycle, participationId: graph.participation.id };
}

async function readParticipationState(
  participationId: string,
): Promise<string> {
  const [row] = await schedulingTestDb
    .select({ state: ministryParticipation.state })
    .from(ministryParticipation)
    .where(eq(ministryParticipation.id, participationId));
  return row?.state ?? 'missing';
}

describe('DbSchedulePublisher.publishCycle (R7 integration)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('below-full without confirmation returns belowFull:true and makes no state change', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { cycle, participationId } = await seedAssignCycleBelowFull({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      cycleName: 'Below Full Cycle',
      volunteerId: seed.adminVolunteerId,
    });

    const manager = createParticipationModules();
    const result = await manager.schedulePublisher.publishCycle({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryAId),
      userId: UserId.from(seed.adminUserId),
    });

    expect(result.published).toBe(false);
    expect(result.belowFull).toBe(true);
    expect(await readParticipationState(participationId)).toBe('assigning');
  });

  it('below-full with confirmation publishes every participation atomically', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { cycle, participationId } = await seedAssignCycleBelowFull({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      cycleName: 'Confirmed Cycle',
      volunteerId: seed.adminVolunteerId,
    });

    const manager = createParticipationModules();
    const result = await manager.schedulePublisher.publishCycle({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryAId),
      userId: UserId.from(seed.adminUserId),
      confirmBelowFull: true,
    });

    expect(result.published).toBe(true);
    expect(result.belowFull).toBe(true);
    expect(result.participations).toHaveLength(1);
    expect(result.participations[0]?.state).toBe('published');
    expect(await readParticipationState(participationId)).toBe('published');
  });

  it('church isolation: church B cannot publish church A participations (R8)', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { cycle, participationId } = await seedAssignCycleBelowFull({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      cycleName: 'Isolated Publish Cycle',
      volunteerId: seed.adminVolunteerId,
    });

    const manager = createParticipationModules();
    await expect(
      manager.schedulePublisher.publishCycle({
        churchId: ChurchId.from(seed.churchBId),
        cycleId: CycleId.from(cycle.id),
        ministryId: MinistryId.from(seed.ministryBId),
        userId: UserId.from(seed.adminUserId),
        confirmBelowFull: true,
      }),
    ).rejects.toThrow(NotFoundError);
    expect(await readParticipationState(participationId)).toBe('assigning');
  });
});

interface SeedStaffedShiftInput {
  churchId: string;
  participationId: string;
  eventTimeBlockId: string;
  roleId: string;
  sectorId: string;
  peopleNeeded: number;
  volunteerIds: string[];
  /** Defaults to the Event's start. */
  startTime?: Date;
}

/** One Shift in the block, asking `peopleNeeded` and holding those Assignments. */
async function seedStaffedShift(input: SeedStaffedShiftInput): Promise<void> {
  const { churchId, participationId, roleId } = input;
  const shiftId = await seedShift({
    churchId,
    participationId,
    eventTimeBlockId: input.eventTimeBlockId,
    startTime: input.startTime ?? EVENT_START,
    endTime: EVENT_END,
  });
  const requirement = await buildShiftRequirement({
    db: schedulingTestDb,
    churchId,
    participationId,
    shiftId,
    roleId,
    sectorId: input.sectorId,
    peopleNeeded: input.peopleNeeded,
  });
  for (const volunteerId of input.volunteerIds) {
    await buildAssignment({
      db: schedulingTestDb,
      churchId,
      participationId,
      shiftId,
      shiftRequirementId: requirement.id,
      volunteerId,
      roleId,
      status: 'pending',
    });
  }
}

interface SeedCompletionScheduleInput {
  seed: Awaited<ReturnType<typeof seedSchedulingPhase3Base>>;
}

/** An open Cycle with one assigning Event, its Role and Sector, and no Shifts yet. */
async function seedCompletionSchedule({ seed }: SeedCompletionScheduleInput) {
  const { churchAId: churchId, ministryAId: ministryId } = seed;
  const cycle = await createSchedulingPhase3Cycle({
    churchId,
    name: 'Completion Cycle',
    startDate: CYCLE_START,
    endDate: CYCLE_END,
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    cycleId: cycle.id,
    ministryId,
    title: 'Live Service',
    start: EVENT_START,
    end: EVENT_END,
  });
  const role = await buildRole({
    db: schedulingTestDb,
    churchId,
    ministryId,
    name: 'Greeter',
  });
  const sector = await buildSector({
    db: schedulingTestDb,
    churchId,
    ministryId,
    name: 'Geral',
  });
  await schedulingTestDb
    .update(ministryParticipation)
    .set({ state: 'assigning' })
    .where(eq(ministryParticipation.id, graph.participation.id));
  const shiftBase = {
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    roleId: role.id,
    sectorId: sector.id,
  };
  const publishInput = {
    churchId: ChurchId.from(churchId),
    cycleId: CycleId.from(cycle.id),
    ministryId: MinistryId.from(ministryId),
    userId: UserId.from(seed.adminUserId),
  };
  const completionInput = {
    churchId: ChurchId.from(churchId),
    participationId: MinistryParticipationId.from(graph.participation.id),
  };
  return { cycle, graph, shiftBase, publishInput, completionInput };
}

describe('Schedule completion and publish (integration)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('caps covered places per requirement while counting every active Assignment', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { graph, shiftBase, completionInput } = await seedCompletionSchedule({
      seed,
    });
    const extra = await seedUnqualifiedMember({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Extra Member',
      email: 'extra-member@example.com',
    });
    // Over-filled by one, beside an empty requirement it cannot cover.
    await seedStaffedShift({
      ...shiftBase,
      peopleNeeded: 1,
      volunteerIds: [seed.adminVolunteerId, extra.volunteerId],
    });
    await seedStaffedShift({
      ...shiftBase,
      peopleNeeded: 1,
      volunteerIds: [],
    });

    const { scheduleReadModel } = createParticipationModules();

    expect(
      await scheduleReadModel.getCompletion(completionInput),
    ).toStrictEqual({
      participationId: graph.participation.id,
      peopleNeeded: 2,
      assignedCount: 2,
      completionPercent: 50,
    });
  });

  it('refuses a below-full publish with exactly the outcome of each participation', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { graph, shiftBase, publishInput } = await seedCompletionSchedule({
      seed,
    });
    await seedStaffedShift({
      ...shiftBase,
      peopleNeeded: 2,
      volunteerIds: [seed.adminVolunteerId],
    });

    const result =
      await createParticipationModules().schedulePublisher.publishCycle(
        publishInput,
      );

    expect(result).toStrictEqual({
      published: false,
      belowFull: true,
      gapCount: 1,
      participations: [
        {
          participationId: graph.participation.id,
          state: 'assigning',
          peopleNeeded: 2,
          assignedCount: 1,
        },
      ],
    });
  });

  it('counts a gap that an over-filled requirement hides from the totals', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { shiftBase, publishInput } = await seedCompletionSchedule({ seed });
    const extra = await seedUnqualifiedMember({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Extra Member',
      email: 'extra-member@example.com',
    });
    await seedStaffedShift({
      ...shiftBase,
      peopleNeeded: 1,
      volunteerIds: [seed.adminVolunteerId, extra.volunteerId],
    });
    await seedStaffedShift({
      ...shiftBase,
      peopleNeeded: 1,
      volunteerIds: [],
    });

    const result =
      await createParticipationModules().schedulePublisher.publishCycle(
        publishInput,
      );

    expect(result.published).toBe(false);
    expect(result.gapCount).toBe(1);
  });

  it('publishes mid-period without confirmation when only a started Shift has a gap', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { graph, shiftBase, publishInput } = await seedCompletionSchedule({
      seed,
    });
    await seedStaffedShift({
      ...shiftBase,
      startTime: new Date('2026-08-02T12:30:00.000Z'),
      peopleNeeded: 1,
      volunteerIds: [],
    });
    await seedStaffedShift({
      ...shiftBase,
      startTime: new Date('2026-08-02T14:00:00.000Z'),
      peopleNeeded: 1,
      volunteerIds: [seed.adminVolunteerId],
    });
    // The first Shift has started; the second has not.
    setTestClock({
      instant: parseInstant({ value: '2026-08-02T13:00:00.000Z' }),
    });

    const result =
      await createParticipationModules().schedulePublisher.publishCycle(
        publishInput,
      );

    expect(result).toStrictEqual({
      published: true,
      belowFull: false,
      participations: [
        {
          participationId: graph.participation.id,
          state: 'published',
          peopleNeeded: 1,
          assignedCount: 1,
        },
      ],
    });
  });

  it('publishes without confirmation, leaving out a wholly cancelled Event', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { cycle, graph, shiftBase, publishInput } =
      await seedCompletionSchedule({ seed });
    await seedStaffedShift({
      ...shiftBase,
      peopleNeeded: 1,
      volunteerIds: [seed.adminVolunteerId],
    });
    const cancelled = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Cancelled Service',
      start: EVENT_START,
      end: EVENT_END,
      status: 'cancelled',
    });
    await seedStaffedShift({
      ...shiftBase,
      participationId: cancelled.participation.id,
      eventTimeBlockId: cancelled.eventTimeBlock.id,
      peopleNeeded: 1,
      volunteerIds: [],
    });

    const result =
      await createParticipationModules().schedulePublisher.publishCycle(
        publishInput,
      );

    expect(result).toStrictEqual({
      published: true,
      belowFull: false,
      participations: [
        {
          participationId: graph.participation.id,
          state: 'published',
          peopleNeeded: 1,
          assignedCount: 1,
        },
      ],
    });
  });

  it('publishes without confirmation when only a cancelled time block is unstaffed', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { graph, shiftBase, publishInput, completionInput } =
      await seedCompletionSchedule({ seed });
    await seedStaffedShift({
      ...shiftBase,
      peopleNeeded: 1,
      volunteerIds: [seed.adminVolunteerId],
    });
    const cancelledBlock = await buildEventTimeBlock({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      eventId: graph.event.id,
      start: fromDate({ date: EVENT_START }),
      end: fromDate({ date: EVENT_END }),
      label: 'Cancelled block',
      status: 'cancelled',
    });
    await seedStaffedShift({
      ...shiftBase,
      eventTimeBlockId: cancelledBlock.id,
      peopleNeeded: 3,
      volunteerIds: [],
    });
    const { scheduleReadModel, schedulePublisher } =
      createParticipationModules();

    expect(
      await scheduleReadModel.getCompletion(completionInput),
    ).toStrictEqual({
      participationId: graph.participation.id,
      peopleNeeded: 1,
      assignedCount: 1,
      completionPercent: 100,
    });
    expect(await schedulePublisher.publishCycle(publishInput)).toStrictEqual({
      published: true,
      belowFull: false,
      participations: [
        {
          participationId: graph.participation.id,
          state: 'published',
          peopleNeeded: 1,
          assignedCount: 1,
        },
      ],
    });
  });
});

describe('DrizzleAssignmentAuditRepository.listByCycle (R5 integration)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('returns cycle-wide audit entries for one ministry and is church-isolated', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Audit Cycle',
      startDate: CYCLE_START,
      endDate: CYCLE_END,
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Audited Service',
      start: EVENT_START,
      end: EVENT_END,
    });
    const shiftId = await seedShift({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: EVENT_START,
      endTime: EVENT_END,
    });
    const { roleId, shiftRequirementId } = await seedRoleRequirement({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      participationId: graph.participation.id,
      shiftId,
    });
    const unrelatedParticipation = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Unrelated service',
      start: new Date('2026-08-08T10:00:00.000Z'),
      end: new Date('2026-08-08T12:00:00.000Z'),
    });
    await expect(
      buildAssignment({
        db: schedulingTestDb,
        churchId: seed.churchAId,
        participationId: unrelatedParticipation.participation.id,
        shiftId,
        shiftRequirementId,
        volunteerId: seed.adminVolunteerId,
        roleId,
        status: 'pending',
      }),
    ).rejects.toThrow('No matching ShiftRequirement');
    const createdAt = parseInstant({ value: '2026-08-01T10:00:00.000Z' });
    const assigned = await buildAssignment({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId,
      volunteerId: seed.adminVolunteerId,
      roleId,
      shiftRequirementId,
      status: 'pending',
      assignedAt: createdAt,
      assignedBy: seed.adminUserId,
    });
    const assignmentId = assigned.id;
    await buildAssignmentAudit({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      assignmentId,
      actorId: seed.adminUserId,
      action: 'created',
      occurredAt: createdAt,
    });

    const repo = new DrizzleAssignmentAuditRepository({ db: schedulingTestDb });
    const items = await repo.listByCycle({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryAId),
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.assignmentId).toBe(assignmentId);

    const churchBItems = await repo.listByCycle({
      churchId: ChurchId.from(seed.churchBId),
      cycleId: CycleId.from(cycle.id),
      ministryId: MinistryId.from(seed.ministryBId),
    });
    expect(churchBItems).toEqual([]);
  });
});
