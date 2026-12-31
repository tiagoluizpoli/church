import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ActuallyServesRepository } from '@/modules/core/domain/contracts/infrastructure/actually-serves.repository';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { EventTemplateRepository } from '@/modules/core/domain/contracts/infrastructure/event-template.repository';
import type { EventTimeBlockRepository } from '@/modules/core/domain/contracts/infrastructure/event-time-block.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { SectorRepository } from '@/modules/core/domain/contracts/infrastructure/sector.repository';
import type { UsuallyServesRepository } from '@/modules/core/domain/contracts/infrastructure/usually-serves.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import { DbAssignmentProposalManager } from '@/modules/scheduling/application/db-assignment-proposal-manager';
import { DbParticipationReader } from '@/modules/scheduling/application/db-participation-reader';
import { DbPrepareManager } from '@/modules/scheduling/application/db-prepare-manager';
import { DbScheduleBuilderReader } from '@/modules/scheduling/application/db-schedule-builder-reader';
import { DbScheduleChangeReader } from '@/modules/scheduling/application/db-schedule-change-reader';
import { DbSchedulePublisher } from '@/modules/scheduling/application/db-schedule-publisher';
import { DbScheduleReadModel } from '@/modules/scheduling/application/db-schedule-read-model';
import { DbUsualSetupManager } from '@/modules/scheduling/application/db-usual-setup-manager';
import { SchedulePublishedNotices } from '@/modules/scheduling/application/schedule-published-notices';
import type { IAssignmentLifecycle } from '@/modules/scheduling/domain/contracts/application/assignment-lifecycle';
import type { IAssignmentProposalManager } from '@/modules/scheduling/domain/contracts/application/assignment-proposal-manager';
import type { IParticipationReader } from '@/modules/scheduling/domain/contracts/application/participation-reader';
import type { IPrepareManager } from '@/modules/scheduling/domain/contracts/application/prepare-manager';
import type { IScheduleBuilderReader } from '@/modules/scheduling/domain/contracts/application/schedule-builder-reader';
import type { ISchedulePublishedNotices } from '@/modules/scheduling/domain/contracts/application/schedule-published-notices';
import type { ISchedulePublisher } from '@/modules/scheduling/domain/contracts/application/schedule-publisher';
import type { IScheduleReadModel } from '@/modules/scheduling/domain/contracts/application/schedule-read-model';
import type { IUsualSetupManager } from '@/modules/scheduling/domain/contracts/application/usual-setup-manager';
import type { IUsualSetupStaffingSeeder } from '@/modules/scheduling/domain/contracts/application/usual-setup-staffing-seeder';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentProposalApplicationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-proposal-application.repository';
import type { AvailabilityCheckRepository } from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';
import type { UsualSetupRepository } from '@/modules/scheduling/domain/contracts/infrastructure/usual-setup.repository';
import type { SchedulingNotificationRequestSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { ShiftSplitter } from '@/modules/scheduling/domain/services/scheduling/shift-splitter';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

/**
 * The Prepare, Usual setup, builder, Proposal, Schedule read model and
 * publisher modules the composition root builds, built the same way for tests
 * from one bag of repositories (a suite's fakes or Drizzle ones).
 */
export interface ParticipationModuleRepositories {
  availabilityCheckRepository: AvailabilityCheckRepository;
  participationRepository: MinistryParticipationRepository;
  shiftRepository: ShiftRepository;
  eventRepository: PlanningEventRepository;
  assignmentRepository: AssignmentRepository;
  proposalApplicationRepository: AssignmentProposalApplicationRepository;
  unavailableShiftRepository: UnavailableShiftRepository;
  eventTimeBlockRepository: EventTimeBlockRepository;
  volunteerRepository: VolunteerRepository;
  ministryRepository: MinistryRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  usualSetupRepository: UsualSetupRepository;
  usuallyServesRepository: UsuallyServesRepository;
  actuallyServesRepository: ActuallyServesRepository;
  eventTemplateRepository: EventTemplateRepository;
  cycleRepository: CycleRepository;
  roleRepository: RoleRepository;
  sectorRepository: SectorRepository;
  churchRepository: ChurchRepository;
  swapRequestRepo: SwapRequestRepository;
  unitOfWork: UnitOfWork;
  assignmentLifecycle: IAssignmentLifecycle;
  staffingSeeder: IUsualSetupStaffingSeeder;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
}

export interface ParticipationModules {
  participationReader: IParticipationReader;
  prepareManager: IPrepareManager;
  usualSetupManager: IUsualSetupManager;
  scheduleBuilderReader: IScheduleBuilderReader;
  assignmentProposalManager: IAssignmentProposalManager;
  scheduleReadModel: IScheduleReadModel;
  schedulePublisher: ISchedulePublisher;
  schedulePublishedNotices: ISchedulePublishedNotices;
}

export function buildParticipationModules(
  repositories: ParticipationModuleRepositories,
): ParticipationModules {
  const scheduleChangeReader = new DbScheduleChangeReader({
    assignmentRepository: repositories.assignmentRepository,
    participationRepository: repositories.participationRepository,
    roleRepository: repositories.roleRepository,
    shiftRepository: repositories.shiftRepository,
  });
  const participationReader = new DbParticipationReader({
    assignmentRepository: repositories.assignmentRepository,
    availabilityCheckRepository: repositories.availabilityCheckRepository,
    ministryRepository: repositories.ministryRepository,
    ministrySchedulingSettingsRepository:
      repositories.ministrySchedulingSettingsRepository,
    participationRepository: repositories.participationRepository,
    roleRepository: repositories.roleRepository,
    sectorRepository: repositories.sectorRepository,
    shiftRepository: repositories.shiftRepository,
    unavailableShiftRepository: repositories.unavailableShiftRepository,
    volunteerRepository: repositories.volunteerRepository,
  });
  const prepareManager = new DbPrepareManager({
    ministrySchedulingSettingsRepository:
      repositories.ministrySchedulingSettingsRepository,
    shiftSplitter: new ShiftSplitter(),
    assignmentRepository: repositories.assignmentRepository,
    churchRepository: repositories.churchRepository,
    cycleRepository: repositories.cycleRepository,
    eventRepository: repositories.eventRepository,
    eventTimeBlockRepository: repositories.eventTimeBlockRepository,
    ministryRepository: repositories.ministryRepository,
    participationRepository: repositories.participationRepository,
    actuallyServesRepository: repositories.actuallyServesRepository,
    shiftRepository: repositories.shiftRepository,
    staffingSeeder: repositories.staffingSeeder,
    unavailableShiftRepository: repositories.unavailableShiftRepository,
    unitOfWork: repositories.unitOfWork,
    participationReader,
  });
  const usualSetupManager = new DbUsualSetupManager({
    eventTemplateRepository: repositories.eventTemplateRepository,
    ministryRepository: repositories.ministryRepository,
    ministrySchedulingSettingsRepository:
      repositories.ministrySchedulingSettingsRepository,
    unitOfWork: repositories.unitOfWork,
    usualSetupRepository: repositories.usualSetupRepository,
    usuallyServesRepository: repositories.usuallyServesRepository,
    participationReader,
  });
  const scheduleBuilderReader = new DbScheduleBuilderReader({
    cycleRepository: repositories.cycleRepository,
    eventRepository: repositories.eventRepository,
    ministryRepository: repositories.ministryRepository,
    participationRepository: repositories.participationRepository,
    roleRepository: repositories.roleRepository,
    shiftRepository: repositories.shiftRepository,
    unitOfWork: repositories.unitOfWork,
    volunteerRepository: repositories.volunteerRepository,
    scheduleChangeReader,
    participationReader,
    objectStorage: new InMemoryObjectStorage(),
  });
  const assignmentProposalManager = new DbAssignmentProposalManager({
    assignmentRepository: repositories.assignmentRepository,
    availabilityCheckRepository: repositories.availabilityCheckRepository,
    cycleRepository: repositories.cycleRepository,
    eventRepository: repositories.eventRepository,
    assignmentLifecycle: repositories.assignmentLifecycle,
    ministryRepository: repositories.ministryRepository,
    participationRepository: repositories.participationRepository,
    proposalApplicationRepository: repositories.proposalApplicationRepository,
    shiftRepository: repositories.shiftRepository,
    unitOfWork: repositories.unitOfWork,
    participationReader,
  });
  const scheduleReadModel = new DbScheduleReadModel({
    churchRepository: repositories.churchRepository,
    eventRepository: repositories.eventRepository,
    ministryRepository: repositories.ministryRepository,
    participationRepository: repositories.participationRepository,
    unitOfWork: repositories.unitOfWork,
    scheduleChangeReader,
  });
  const schedulePublishedNotices = new SchedulePublishedNotices({
    churchRepository: repositories.churchRepository,
    cycleRepository: repositories.cycleRepository,
    eventRepository: repositories.eventRepository,
    ministryRepository: repositories.ministryRepository,
    notifications: repositories.notifications,
    participationRepository: repositories.participationRepository,
    volunteerRepository: repositories.volunteerRepository,
    scheduleChangeReader,
  });
  const schedulePublisher = new DbSchedulePublisher({
    churchRepository: repositories.churchRepository,
    cycleRepository: repositories.cycleRepository,
    eventRepository: repositories.eventRepository,
    ministryRepository: repositories.ministryRepository,
    notifications: repositories.notifications,
    participationRepository: repositories.participationRepository,
    shiftRepository: repositories.shiftRepository,
    unitOfWork: repositories.unitOfWork,
    volunteerRepository: repositories.volunteerRepository,
    scheduleChangeReader,
    publishedNotices: schedulePublishedNotices,
  });
  return {
    participationReader,
    prepareManager,
    usualSetupManager,
    scheduleBuilderReader,
    assignmentProposalManager,
    scheduleReadModel,
    schedulePublisher,
    schedulePublishedNotices,
  };
}
