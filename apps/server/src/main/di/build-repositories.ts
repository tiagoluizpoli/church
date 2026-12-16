import { DrizzleActuallyServesRepository } from '../../infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleAssignmentRepository } from '../../infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '../../infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleAssignmentProposalApplicationRepository } from '../../infrastructure/repositories/drizzle-assignment-proposal-application.repository';
import { DrizzleAvailabilityCheckRepository } from '../../infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleChurchRepository } from '../../infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '../../infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchProgrammeRepository } from '../../infrastructure/repositories/drizzle-church-programme.repository';
import { DrizzleCycleRepository } from '../../infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventRepository } from '../../infrastructure/repositories/drizzle-event.repository';
import { DrizzleEventGroupRepository } from '../../infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleEventTemplateRepository } from '../../infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '../../infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleInvitationListRepository } from '../../infrastructure/repositories/drizzle-invitation-list.repository';
import { DrizzleInvitationVerificationCodeRepository } from '../../infrastructure/repositories/drizzle-invitation-verification-code.repository';
import { DrizzleMembershipSchedulingRepository } from '../../infrastructure/repositories/drizzle-membership-scheduling.repository';
import { DrizzleMinistryRepository } from '../../infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryInvitationRepository } from '../../infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleMinistryMembersRepository } from '../../infrastructure/repositories/drizzle-ministry-members.repository';
import { DrizzleMinistryMembershipRepository } from '../../infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleMinistryParticipationRepository } from '../../infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '../../infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleNotificationRepository } from '../../infrastructure/repositories/drizzle-notification.repository';
import { DrizzleOutboxRepository } from '../../infrastructure/repositories/drizzle-outbox.repository';
import { DrizzlePeopleListRepository } from '../../infrastructure/repositories/drizzle-people-list.repository';
import { DrizzlePlanningEventRepository } from '../../infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzlePublicEventRepository } from '../../infrastructure/repositories/drizzle-public-event.repository';
import { DrizzleRedemptionRepository } from '../../infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleRoleRepository } from '../../infrastructure/repositories/drizzle-role.repository';
import { DrizzleScheduleExportRepository } from '../../infrastructure/repositories/drizzle-schedule-export.repository';
import { DrizzleSchedulingArchiveBlockers } from '../../infrastructure/repositories/drizzle-scheduling-archive-blockers';
import { DrizzleSchedulingMinistryRepository } from '../../infrastructure/repositories/drizzle-scheduling-ministry.repository';
import { DrizzleSectorRepository } from '../../infrastructure/repositories/drizzle-sector.repository';
import { DrizzleSecurityLogRepository } from '../../infrastructure/repositories/drizzle-security-log.repository';
import { DrizzleSetupProgressRepository } from '../../infrastructure/repositories/drizzle-setup-progress.repository';
import { DrizzleShiftRepository } from '../../infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '../../infrastructure/repositories/drizzle-swap-request.repository';
import { DrizzleTemplatePrecedenceRepository } from '../../infrastructure/repositories/drizzle-template-precedence.repository';
import { DrizzleUnavailableShiftRepository } from '../../infrastructure/repositories/drizzle-unavailable-shift.repository';
import { DrizzleUnitOfWork } from '../../infrastructure/repositories/drizzle-unit-of-work';
import { DrizzleUsualSetupRepository } from '../../infrastructure/repositories/drizzle-usual-setup.repository';
import { DrizzleUsuallyServesRepository } from '../../infrastructure/repositories/drizzle-usually-serves.repository';
import { DrizzleVolunteerRepository } from '../../infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '../../infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { SchedulingMinistryReview } from '../../infrastructure/repositories/ministry-needs-review.sql';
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
