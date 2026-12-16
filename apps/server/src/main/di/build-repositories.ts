import {
  DrizzleActuallyServesRepository,
  DrizzleAssignmentAuditRepository,
  DrizzleAssignmentProposalApplicationRepository,
  DrizzleAssignmentRepository,
  DrizzleAvailabilityCheckRepository,
  DrizzleChurchAccessRepository,
  DrizzleChurchProgrammeRepository,
  DrizzleChurchRepository,
  DrizzleCycleRepository,
  DrizzleEventGroupRepository,
  DrizzleEventRepository,
  DrizzleEventTemplateRepository,
  DrizzleEventTimeBlockRepository,
  DrizzleInvitationListRepository,
  DrizzleInvitationVerificationCodeRepository,
  DrizzleMembershipSchedulingRepository,
  DrizzleMinistryInvitationRepository,
  DrizzleMinistryMembershipRepository,
  DrizzleMinistryMembersRepository,
  DrizzleMinistryParticipationRepository,
  DrizzleMinistryRepository,
  DrizzleMinistrySchedulingSettingsRepository,
  DrizzleNotificationRepository,
  DrizzleOutboxRepository,
  DrizzlePeopleListRepository,
  DrizzlePlanningEventRepository,
  DrizzlePublicEventRepository,
  DrizzleRedemptionRepository,
  DrizzleRoleRepository,
  DrizzleScheduleExportRepository,
  DrizzleSchedulingArchiveBlockers,
  DrizzleSchedulingMinistryRepository,
  DrizzleSectorRepository,
  DrizzleSecurityLogRepository,
  DrizzleSetupProgressRepository,
  DrizzleShiftRepository,
  DrizzleSwapRequestRepository,
  DrizzleTemplatePrecedenceRepository,
  DrizzleUnavailableShiftRepository,
  DrizzleUnitOfWork,
  DrizzleUsuallyServesRepository,
  DrizzleUsualSetupRepository,
  DrizzleVolunteerRepository,
  DrizzleVolunteerTransferRepository,
  SchedulingMinistryReview,
} from '../../infrastructure/repositories';
import type {
  BuildRepositoriesInput,
  Repositories,
} from './build-repositories.types';
import { inboxKinds } from './notification-kinds';

export function buildRepositories({
  config,
  database,
  overrides,
}: BuildRepositoriesInput): Repositories {
  const eventRepository =
    overrides.eventRepository ?? new DrizzleEventRepository({ db: database });
  const eventTemplateRepository =
    overrides.eventTemplateRepository ??
    new DrizzleEventTemplateRepository({ db: database });
  const templatePrecedenceRepository =
    overrides.templatePrecedenceRepository ??
    new DrizzleTemplatePrecedenceRepository({ db: database });
  const cycleRepository =
    overrides.cycleRepository ?? new DrizzleCycleRepository({ db: database });
  const planningEventRepository =
    overrides.planningEventRepository ??
    new DrizzlePlanningEventRepository({ db: database });
  const volunteerRepository =
    overrides.volunteerRepository ??
    new DrizzleVolunteerRepository({ db: database });
  const assignmentRepository =
    overrides.assignmentRepository ??
    new DrizzleAssignmentRepository({ db: database });
  const swapRequestRepository =
    overrides.swapRequestRepository ??
    new DrizzleSwapRequestRepository({ db: database });
  const assignmentAuditRepository =
    overrides.assignmentAuditRepository ??
    new DrizzleAssignmentAuditRepository({ db: database });
  const assignmentProposalApplicationRepository =
    overrides.assignmentProposalApplicationRepository ??
    new DrizzleAssignmentProposalApplicationRepository({ db: database });
  const unavailableShiftRepository =
    overrides.unavailableShiftRepository ??
    new DrizzleUnavailableShiftRepository({ db: database });
  const availabilityCheckRepository =
    overrides.availabilityCheckRepository ??
    new DrizzleAvailabilityCheckRepository({ db: database });
  const ministryParticipationRepository =
    overrides.ministryParticipationRepository ??
    new DrizzleMinistryParticipationRepository({ db: database });
  const usualSetupRepository =
    overrides.usualSetupRepository ??
    new DrizzleUsualSetupRepository({ db: database });
  const usuallyServesRepository =
    overrides.usuallyServesRepository ??
    new DrizzleUsuallyServesRepository({ db: database });
  const actuallyServesRepository =
    overrides.actuallyServesRepository ??
    new DrizzleActuallyServesRepository({ db: database });
  const shiftRepository =
    overrides.shiftRepository ?? new DrizzleShiftRepository({ db: database });
  const churchRepository =
    overrides.churchRepository ?? new DrizzleChurchRepository({ db: database });
  const churchProgrammeRepository =
    overrides.churchProgrammeRepository ??
    new DrizzleChurchProgrammeRepository({ db: database });

  const publicEventRepository =
    overrides.publicEventRepository ??
    new DrizzlePublicEventRepository({ db: database });
  const ministryRepository =
    overrides.ministryRepository ??
    new DrizzleMinistryRepository({
      db: database,
      reviewAnswers: [new SchedulingMinistryReview({ db: database })],
    });
  const invitationVerificationCodeRepository =
    overrides.invitationVerificationCodeRepository ??
    new DrizzleInvitationVerificationCodeRepository({ db: database, config });
  const redemptionRepository =
    overrides.redemptionRepository ??
    new DrizzleRedemptionRepository({ db: database, volunteerRepository });
  const volunteerTransferRepository =
    overrides.volunteerTransferRepository ??
    new DrizzleVolunteerTransferRepository({ db: database });
  const securityLogRepository =
    overrides.securityLogRepository ??
    new DrizzleSecurityLogRepository({ db: database });
  const ministryInvitationRepository =
    overrides.ministryInvitationRepository ??
    new DrizzleMinistryInvitationRepository({ db: database, config });
  const outboxRepository =
    overrides.outboxRepository ?? new DrizzleOutboxRepository({ db: database });
  const roleRepository =
    overrides.roleRepository ?? new DrizzleRoleRepository({ db: database });
  const sectorRepository =
    overrides.sectorRepository ?? new DrizzleSectorRepository({ db: database });
  const archiveBlockerAnswers = overrides.archiveBlockerAnswers ?? [
    new DrizzleSchedulingArchiveBlockers({ db: database }),
  ];
  const scheduleExportRepository =
    overrides.scheduleExportRepository ??
    new DrizzleScheduleExportRepository({ db: database });
  const ministrySchedulingSettingsRepository =
    overrides.ministrySchedulingSettingsRepository ??
    new DrizzleMinistrySchedulingSettingsRepository({ db: database });
  const eventGroupRepository =
    overrides.eventGroupRepository ??
    new DrizzleEventGroupRepository({
      db: database,
      ministrySchedulingSettingsRepository,
    });
  const eventTimeBlockRepository =
    overrides.eventTimeBlockRepository ??
    new DrizzleEventTimeBlockRepository({ db: database });
  const notificationRepository =
    overrides.notificationRepository ??
    new DrizzleNotificationRepository({ db: database, inboxKinds });
  const invitationListRepository =
    overrides.invitationListRepository ??
    new DrizzleInvitationListRepository({ db: database });
  const churchAccessRepository =
    overrides.churchAccessRepository ??
    new DrizzleChurchAccessRepository({ db: database });
  const ministryMembershipRepository =
    overrides.ministryMembershipRepository ??
    new DrizzleMinistryMembershipRepository({ db: database });
  const membershipSchedulingRepository =
    overrides.membershipSchedulingRepository ??
    new DrizzleMembershipSchedulingRepository({ db: database });
  const schedulingMinistryRepository =
    overrides.schedulingMinistryRepository ??
    new DrizzleSchedulingMinistryRepository({ db: database });

  const peopleListRepository =
    overrides.peopleListRepository ??
    new DrizzlePeopleListRepository({ db: database });
  const ministryMembersRepository =
    overrides.ministryMembersRepository ??
    new DrizzleMinistryMembersRepository({ db: database });
  const setupProgressRepository =
    overrides.setupProgressRepository ??
    new DrizzleSetupProgressRepository({ db: database });
  const unitOfWork =
    overrides.unitOfWork ?? new DrizzleUnitOfWork({ db: database });

  return {
    eventRepository,
    eventTemplateRepository,
    templatePrecedenceRepository,
    cycleRepository,
    planningEventRepository,
    volunteerRepository,
    assignmentRepository,
    swapRequestRepository,
    assignmentAuditRepository,
    assignmentProposalApplicationRepository,
    unavailableShiftRepository,
    availabilityCheckRepository,
    ministryParticipationRepository,
    usualSetupRepository,
    usuallyServesRepository,
    actuallyServesRepository,
    shiftRepository,
    churchRepository,
    publicEventRepository,
    churchProgrammeRepository,
    ministryRepository,
    invitationVerificationCodeRepository,
    redemptionRepository,
    volunteerTransferRepository,
    securityLogRepository,
    ministryInvitationRepository,
    outboxRepository,
    roleRepository,
    sectorRepository,
    archiveBlockerAnswers,
    scheduleExportRepository,
    eventGroupRepository,
    ministrySchedulingSettingsRepository,
    eventTimeBlockRepository,
    notificationRepository,
    invitationListRepository,
    peopleListRepository,
    ministryMembersRepository,
    setupProgressRepository,
    churchAccessRepository,
    ministryMembershipRepository,
    membershipSchedulingRepository,
    schedulingMinistryRepository,
    unitOfWork,
  };
}
