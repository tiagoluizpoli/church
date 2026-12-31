import type {
  BuildRepositoriesInput,
  Repositories,
} from './build-repositories.types';
import { inboxKinds } from './notification-kinds';
import { DrizzleBillRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill.repository';
import { DrizzleBillInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill-invoice.repository';
import { DrizzleBillNoticeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill-notice.repository';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleBillingProfileRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-profile.repository';
import { DrizzleChargeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-charge.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleGraceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-grace.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePaymentHintRepository } from '@/modules/billing/infrastructure/repositories/drizzle-payment-hint.repository';
import { DrizzlePixAutomaticRepository } from '@/modules/billing/infrastructure/repositories/drizzle-pix-automatic.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleProviderCleanUpRepository } from '@/modules/billing/infrastructure/repositories/drizzle-provider-clean-up.repository';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { DrizzleAccountDeletionRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-deletion.repository';
import { DrizzleAccountPhotoRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-photo.repository';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchLegalDetailsRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-legal-details.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleChurchProgrammeRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-programme.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleInvitationListRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-list.repository';
import { DrizzleInvitationVerificationCodeRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-verification-code.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryInvitationRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleMinistryMembersRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-members.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleNamedMessageRepository } from '@/modules/core/infrastructure/repositories/drizzle-named-message.repository';
import { DrizzleNotificationRepository } from '@/modules/core/infrastructure/repositories/drizzle-notification.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleOwnershipTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-ownership-transfer.repository';
import { DrizzlePeopleListRepository } from '@/modules/core/infrastructure/repositories/drizzle-people-list.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzlePublicEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-public-event.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleRunningTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-running-time-block.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { DrizzleSectorRepository } from '@/modules/core/infrastructure/repositories/drizzle-sector.repository';
import { DrizzleSecurityLogRepository } from '@/modules/core/infrastructure/repositories/drizzle-security-log.repository';
import { DrizzleSetupProgressRepository } from '@/modules/core/infrastructure/repositories/drizzle-setup-progress.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/modules/core/infrastructure/repositories/drizzle-template-precedence.repository';
import { DrizzleTimedJobRepository } from '@/modules/core/infrastructure/repositories/drizzle-timed-job.repository';
import { DrizzleUsuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-usually-serves.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleAssignmentProposalApplicationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-proposal-application.repository';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleEventGroupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleMembershipSchedulingRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-membership-scheduling.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleScheduleExportRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-schedule-export.repository';
import { DrizzleSchedulingAccountDeletionRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-account-deletion.repository';
import { DrizzleSchedulingArchiveBlockers } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-archive-blockers';
import { DrizzleSchedulingMinistryRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-ministry.repository';
import { DrizzleSchedulingRetentionRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-retention.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import { DrizzleUnavailableShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-unavailable-shift.repository';
import { DrizzleUsualSetupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-usual-setup.repository';
import { SchedulingMinistryReview } from '@/modules/scheduling/infrastructure/repositories/ministry-needs-review.sql';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';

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
  const timedJobRepository =
    overrides.timedJobRepository ??
    new DrizzleTimedJobRepository({ db: database });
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
  const churchModuleRepository =
    overrides.churchModuleRepository ??
    new DrizzleChurchModuleRepository({ db: database });
  const runningTimeBlockRepository =
    overrides.runningTimeBlockRepository ??
    new DrizzleRunningTimeBlockRepository({ db: database });
  const ownershipTransferRepository =
    overrides.ownershipTransferRepository ??
    new DrizzleOwnershipTransferRepository({ db: database });
  const operatorActionRepository =
    overrides.operatorActionRepository ?? new DrizzleOperatorActionRepository();
  const platformSettingsRepository =
    overrides.platformSettingsRepository ??
    new DrizzleRuntimeConfigurationRepository({ db: database });
  const priceTableRepository =
    overrides.priceTableRepository ??
    new DrizzlePriceTableRepository({ db: database });
  const memberCountRepository =
    overrides.memberCountRepository ??
    new DrizzleMemberCountRepository({ db: database });
  const moduleTrialRepository =
    overrides.moduleTrialRepository ??
    new DrizzleModuleTrialRepository({ db: database });
  const courtesyRepository =
    overrides.courtesyRepository ??
    new DrizzleCourtesyRepository({ db: database });
  const termsRepository =
    overrides.termsRepository ?? new DrizzleTermsRepository({ db: database });
  const billingAudienceRepository =
    overrides.billingAudienceRepository ??
    new DrizzleBillingAudienceRepository({ db: database });
  const billingProfileRepository =
    overrides.billingProfileRepository ??
    new DrizzleBillingProfileRepository({ db: database });
  const billRepository =
    overrides.billRepository ?? new DrizzleBillRepository({ db: database });
  const billInvoiceRepository =
    overrides.billInvoiceRepository ??
    new DrizzleBillInvoiceRepository({ db: database });
  const chargeRepository =
    overrides.chargeRepository ?? new DrizzleChargeRepository({ db: database });
  const paymentHintRepository =
    overrides.paymentHintRepository ??
    new DrizzlePaymentHintRepository({ db: database });
  const serviceInvoiceRepository =
    overrides.serviceInvoiceRepository ??
    new DrizzleServiceInvoiceRepository({ db: database });
  const pixAutomaticRepository =
    overrides.pixAutomaticRepository ??
    new DrizzlePixAutomaticRepository({ db: database });
  const providerCleanUpRepository =
    overrides.providerCleanUpRepository ??
    new DrizzleProviderCleanUpRepository({ db: database });
  const graceRepository =
    overrides.graceRepository ?? new DrizzleGraceRepository({ db: database });
  const billNoticeRepository =
    overrides.billNoticeRepository ??
    new DrizzleBillNoticeRepository({ db: database });
  const churchLegalDetailsRepository =
    overrides.churchLegalDetailsRepository ??
    new DrizzleChurchLegalDetailsRepository({ db: database });
  const ministryMembershipRepository =
    overrides.ministryMembershipRepository ??
    new DrizzleMinistryMembershipRepository({ db: database });
  const membershipSchedulingRepository =
    overrides.membershipSchedulingRepository ??
    new DrizzleMembershipSchedulingRepository({ db: database });
  const accountDeletionRepository =
    overrides.accountDeletionRepository ??
    new DrizzleAccountDeletionRepository({ db: database });
  const accountPhotoRepository =
    overrides.accountPhotoRepository ??
    new DrizzleAccountPhotoRepository({ db: database });
  const namedMessageRepository =
    overrides.namedMessageRepository ??
    new DrizzleNamedMessageRepository({ db: database });
  const schedulingAccountDeletionRepository =
    overrides.schedulingAccountDeletionRepository ??
    new DrizzleSchedulingAccountDeletionRepository({ db: database });
  const schedulingRetentionRepository =
    overrides.schedulingRetentionRepository ??
    new DrizzleSchedulingRetentionRepository({ db: database });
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
    timedJobRepository,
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
    churchModuleRepository,
    runningTimeBlockRepository,
    ownershipTransferRepository,
    operatorActionRepository,
    platformSettingsRepository,
    ministryMembershipRepository,
    membershipSchedulingRepository,
    accountDeletionRepository,
    accountPhotoRepository,
    namedMessageRepository,
    schedulingAccountDeletionRepository,
    schedulingRetentionRepository,
    schedulingMinistryRepository,
    priceTableRepository,
    moduleTrialRepository,
    courtesyRepository,
    billingAudienceRepository,
    termsRepository,
    memberCountRepository,
    billingProfileRepository,
    billRepository,
    billInvoiceRepository,
    chargeRepository,
    paymentHintRepository,
    pixAutomaticRepository,
    serviceInvoiceRepository,
    providerCleanUpRepository,
    graceRepository,
    billNoticeRepository,
    churchLegalDetailsRepository,
    unitOfWork,
  };
}
