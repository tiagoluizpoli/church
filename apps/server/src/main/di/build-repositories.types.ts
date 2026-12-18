import type { CompositionRootDependencies } from './dependencies.types';

export type Repositories = Pick<
  CompositionRootDependencies,
  | 'eventRepository'
  | 'eventTemplateRepository'
  | 'templatePrecedenceRepository'
  | 'cycleRepository'
  | 'planningEventRepository'
  | 'volunteerRepository'
  | 'assignmentRepository'
  | 'swapRequestRepository'
  | 'assignmentAuditRepository'
  | 'assignmentProposalApplicationRepository'
  | 'unavailableShiftRepository'
  | 'availabilityCheckRepository'
  | 'ministryParticipationRepository'
  | 'usualSetupRepository'
  | 'usuallyServesRepository'
  | 'actuallyServesRepository'
  | 'shiftRepository'
  | 'churchRepository'
  | 'publicEventRepository'
  | 'churchProgrammeRepository'
  | 'ministryRepository'
  | 'invitationVerificationCodeRepository'
  | 'redemptionRepository'
  | 'volunteerTransferRepository'
  | 'securityLogRepository'
  | 'ministryInvitationRepository'
  | 'outboxRepository'
  | 'timedJobRepository'
  | 'roleRepository'
  | 'sectorRepository'
  | 'archiveBlockerAnswers'
  | 'scheduleExportRepository'
  | 'eventGroupRepository'
  | 'ministrySchedulingSettingsRepository'
  | 'eventTimeBlockRepository'
  | 'notificationRepository'
  | 'invitationListRepository'
  | 'peopleListRepository'
  | 'ministryMembersRepository'
  | 'setupProgressRepository'
  | 'churchAccessRepository'
  | 'ownershipTransferRepository'
  | 'platformSettingsRepository'
  | 'ministryMembershipRepository'
  | 'membershipSchedulingRepository'
  | 'schedulingMinistryRepository'
  | 'unitOfWork'
>;

export interface BuildRepositoriesInput {
  config: CompositionRootDependencies['config'];
  database: CompositionRootDependencies['db'];
  overrides: Partial<CompositionRootDependencies>;
}
