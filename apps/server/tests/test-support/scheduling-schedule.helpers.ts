import { appConfig } from '@church/app-config';
import { ministryParticipation, sector } from '@church/db';
import { fromDate } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { inboxKinds } from '@/main/di/notification-kinds';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import type { DbVolunteerHomeManager } from '@/modules/core/application/db-volunteer-home-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleNotificationRepository } from '@/modules/core/infrastructure/repositories/drizzle-notification.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleSectorRepository } from '@/modules/core/infrastructure/repositories/drizzle-sector.repository';
import { DrizzleUsuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-usually-serves.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DbAssignmentManager } from '@/modules/scheduling/application/db-assignment-manager';
import type { DbVolunteerManager } from '@/modules/scheduling/application/db-volunteer-manager';
import { UsualSetupStaffingSeeder } from '@/modules/scheduling/application/usual-setup-staffing-seeder';
import type { SchedulingNotificationRequestSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { ProfileSeeder } from '@/modules/scheduling/domain/services/church-identity/profile-seeder';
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
  buildParticipationInclusions,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildRoleQualification,
  buildVolunteerWithMembership,
} from '@/seeds/builders/volunteer';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { schedulingTestDb } from '@/tests/scheduling-reshape/setup';
import { buildDrizzleAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';
import { createChurchNotificationsSpy } from '@/tests/test-support/church-notifications-spy';
import { schedulingInboxPage } from '@/tests/test-support/inbox-page-rewording';
import {
  buildParticipationModules,
  type ParticipationModules,
} from '@/tests/test-support/participation-modules';
import { buildDrizzleSwapRequestCoverNotices } from '@/tests/test-support/swap-request-cover-notices';
import { buildVolunteerManagers } from '@/tests/test-support/volunteer-managers';

/**
 * The managers and seed steps the assign (phase 6) and live-change
 * (phase 7) suites share. Each suite keeps its own values and defaults.
 */

export interface SchedulingManagers {
  assignmentManager: DbAssignmentManager;
  participationModules: ParticipationModules;
  volunteerHomeManager: DbVolunteerHomeManager;
  volunteerManager: DbVolunteerManager;
  assignmentRepo: DrizzleAssignmentRepository;
  participationRepo: DrizzleMinistryParticipationRepository;
  notificationSpy: ReturnType<typeof createChurchNotificationsSpy>;
}

export interface CreateSchedulingManagersInput {
  /** Replaces the recording spy, e.g. to write real outbox rows. */
  notifications?: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  /** Replaces the Role repository, e.g. to pause a write mid-transaction. */
  roleRepository?: RoleRepository;
}

export interface SeedRoleQualificationInput {
  churchId: string;
  membershipId: string;
  roleId: string;
}

export function createSchedulingManagers({
  notifications,
  roleRepository,
}: CreateSchedulingManagersInput = {}): SchedulingManagers {
  const assignmentRepo = new DrizzleAssignmentRepository({
    db: schedulingTestDb,
  });
  const participationRepo = new DrizzleMinistryParticipationRepository({
    db: schedulingTestDb,
  });
  const shiftRepo = new DrizzleShiftRepository({ db: schedulingTestDb });
  const volunteerRepo = new DrizzleVolunteerRepository({
    db: schedulingTestDb,
  });
  const ministryRepo = new DrizzleMinistryRepository({
    db: schedulingTestDb,
    reviewAnswers: [],
  });
  const unavailableShiftRepo = new DrizzleUnavailableShiftRepository({
    db: schedulingTestDb,
  });
  const eventTimeBlockRepo = new DrizzleEventTimeBlockRepository({
    db: schedulingTestDb,
  });
  const eventRepo = new DrizzlePlanningEventRepository({
    db: schedulingTestDb,
  });
  const notificationSpy = createChurchNotificationsSpy();
  const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });
  const plainEventRepo = new DrizzleEventRepository({ db: schedulingTestDb });
  const availabilityCheckRepo = new DrizzleAvailabilityCheckRepository({
    db: schedulingTestDb,
  });
  const usualSetupRepository = new DrizzleUsualSetupRepository({
    db: schedulingTestDb,
  });
  const actuallyServesRepository = new DrizzleActuallyServesRepository({
    db: schedulingTestDb,
  });

  const { assignmentLifecycle, assignmentFactsReader } =
    buildDrizzleAssignmentLifecycle({ db: schedulingTestDb });

  const participationModules = buildParticipationModules({
    availabilityCheckRepository: availabilityCheckRepo,
    participationRepository: participationRepo,
    shiftRepository: shiftRepo,
    eventRepository: eventRepo,
    assignmentRepository: assignmentRepo,
    assignmentLifecycle,
    proposalApplicationRepository:
      new DrizzleAssignmentProposalApplicationRepository({
        db: schedulingTestDb,
      }),
    unavailableShiftRepository: unavailableShiftRepo,
    eventTimeBlockRepository: eventTimeBlockRepo,
    volunteerRepository: volunteerRepo,
    ministryRepository: ministryRepo,
    ministrySchedulingSettingsRepository:
      new DrizzleMinistrySchedulingSettingsRepository({ db: schedulingTestDb }),
    usualSetupRepository,
    usuallyServesRepository: new DrizzleUsuallyServesRepository({
      db: schedulingTestDb,
    }),
    actuallyServesRepository,
    churchRepository: new DrizzleChurchRepository({ db: schedulingTestDb }),
    swapRequestRepo: new DrizzleSwapRequestRepository({
      db: schedulingTestDb,
    }),
    staffingSeeder: new UsualSetupStaffingSeeder({
      profileSeeder: new ProfileSeeder(),
      participationRepository: participationRepo,
      actuallyServesRepository,
      shiftRepository: shiftRepo,
      usualSetupRepository,
      ministryRepository: ministryRepo,
      ministrySchedulingSettingsRepository:
        new DrizzleMinistrySchedulingSettingsRepository({
          db: schedulingTestDb,
        }),
    }),
    cycleRepository: new DrizzleCycleRepository({ db: schedulingTestDb }),
    eventTemplateRepository: new DrizzleEventTemplateRepository({
      db: schedulingTestDb,
    }),
    roleRepository:
      roleRepository ?? new DrizzleRoleRepository({ db: schedulingTestDb }),
    sectorRepository: new DrizzleSectorRepository({ db: schedulingTestDb }),
    notifications: notifications ?? notificationSpy,
    unitOfWork,
  });

  return {
    assignmentManager: new DbAssignmentManager({
      assignmentRepo,
      auditRepo: new DrizzleAssignmentAuditRepository({ db: schedulingTestDb }),
      shiftRepository: shiftRepo,
      participationRepository: participationRepo,
      cycleRepository: new DrizzleCycleRepository({ db: schedulingTestDb }),
      assignmentLifecycle,
      assignmentFactsReader,
      swapRequestCoverNotices: buildDrizzleSwapRequestCoverNotices({
        db: schedulingTestDb,
        notifications: notifications ?? notificationSpy,
      }),
      schedulePublishedNotices: participationModules.schedulePublishedNotices,
      unitOfWork,
    }),
    participationModules,
    ...buildVolunteerManagers({
      swapRequestRepo: new DrizzleSwapRequestRepository({
        db: schedulingTestDb,
      }),
      volunteerRepo,
      assignmentRepo,
      unavailableShiftRepo,
      notificationRepo: new DrizzleNotificationRepository({
        db: schedulingTestDb,
        inboxKinds,
      }),
      notificationKinds: schedulingInboxPage({ db: schedulingTestDb }),
      eventRepo: plainEventRepo,
      shiftRepo,
      ministryRepo,
      participationRepo,
      roleRepo: new DrizzleRoleRepository({ db: schedulingTestDb }),
      availabilityCheckRepo,
      cycleRepo: new DrizzleCycleRepository({ db: schedulingTestDb }),
      churchRepo: new DrizzleChurchRepository({ db: schedulingTestDb }),
      authorityManager: new DbAuthorityManager({
        permissionCatalog,
        actorRepository: new DrizzleAuthorityActorResolver({
          db: schedulingTestDb,
        }),
        scopeRepository: new DrizzleSchedulingScopeResolver({
          db: schedulingTestDb,
        }),
        ministryRepository: ministryRepo,
      }),
      unitOfWork,
      config: appConfig,
    }),
    assignmentRepo,
    participationRepo,
    notificationSpy,
  };
}

export interface SeedRoleInput {
  churchId: string;
  ministryId: string;
  name: string;
}

export async function seedRole(input: SeedRoleInput) {
  return await buildRole({ db: schedulingTestDb, ...input });
}

export interface SeedVolunteerMembershipInput {
  churchId: string;
  ministryId: string;
  name: string;
  email: string;
  ministryAccessLevel?: 'leader' | 'volunteer';
}

export async function seedVolunteerMembership(
  input: SeedVolunteerMembershipInput,
) {
  const { volunteer, membership } = await buildVolunteerWithMembership({
    db: schedulingTestDb,
    ...input,
  });

  return { volunteer, membership };
}

export async function seedRoleQualification(
  input: SeedRoleQualificationInput,
): Promise<void> {
  await buildRoleQualification({
    db: schedulingTestDb,
    churchId: input.churchId,
    ministryMembershipId: input.membershipId,
    roleId: input.roleId,
  });
}

export interface SeedShiftInput {
  churchId: string;
  participationId: string;
  eventTimeBlockId: string;
  startTime: Date;
  endTime: Date;
  label: string;
}

export async function seedShift(input: SeedShiftInput) {
  return await buildShift({
    db: schedulingTestDb,
    churchId: input.churchId,
    participationId: input.participationId,
    eventTimeBlockId: input.eventTimeBlockId,
    start: fromDate({ date: input.startTime }),
    end: fromDate({ date: input.endTime }),
    label: input.label,
  });
}

export interface SeedInclusionInput {
  churchId: string;
  participationId: string;
  eventTimeBlockId: string;
}

/** Makes the Participation serve the block, as preparation does before creating its Shifts. */
export async function seedInclusion({
  eventTimeBlockId,
  ...input
}: SeedInclusionInput) {
  await buildParticipationInclusions({
    db: schedulingTestDb,
    ...input,
    eventTimeBlockIds: [eventTimeBlockId],
  });
}

export interface SeedRequirementInput {
  churchId: string;
  participationId: string;
  shiftId: string;
  roleId: string;
  peopleNeeded: number;
  sectorId?: string;
}

/** Without a `sectorId`, the requirement lands in the participation Ministry's `Geral` Sector. */
export async function seedRequirement({
  sectorId,
  ...input
}: SeedRequirementInput) {
  const [participation] = await schedulingTestDb
    .select({ ministryId: ministryParticipation.ministryId })
    .from(ministryParticipation)
    .where(eq(ministryParticipation.id, input.participationId));
  const ministryId = participation?.ministryId as string;
  const [existing] = sectorId
    ? []
    : await schedulingTestDb
        .select({ id: sector.id })
        .from(sector)
        .where(
          and(eq(sector.ministryId, ministryId), eq(sector.name, 'Geral')),
        );
  const resolved =
    sectorId ??
    existing?.id ??
    (
      await buildSector({
        db: schedulingTestDb,
        churchId: input.churchId,
        ministryId,
        name: 'Geral',
      })
    ).id;
  return await buildShiftRequirement({
    db: schedulingTestDb,
    ...input,
    sectorId: resolved,
  });
}
