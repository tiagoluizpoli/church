import type { AppConfig } from '@church/app-config';
import type { db } from '@church/db';
import type { TypstRenderer } from '@lunalabs/document-rendering';
import type { ObjectStorage } from '@lunalabs/file-storage';
import type { IOutboxDrainer } from '@lunalabs/notifications';
import type {
  IActiveChurchResolver,
  IActiveChurchSelectionManager,
  IAssignmentManager,
  IAssignmentProposalManager,
  IAuthorityManager,
  IAvailabilityCheckManager,
  IChurchAccessManager,
  IChurchSettingsManager,
  ICycleManager,
  IElapsedCycleResolver,
  IEventGroupManager,
  IEventTemplateManager,
  IInvitationListManager,
  IInvitationVerificationCodeManager,
  IMinistryInvitationManager,
  IMinistryManager,
  IMinistryMembershipManager,
  IMinistryMembersListManager,
  IMinistryRoleManager,
  INotificationManager,
  IPeopleListManager,
  IPlanningEventManager,
  IPrepareManager,
  IPublicChurchProfileManager,
  IPublicEventManager,
  IRedemptionManager,
  IScheduleBuilderReader,
  IScheduleExportReader,
  ISchedulePublisher,
  IScheduleReadModel,
  ISectorManager,
  ISetupProgressManager,
  ISwapRequestListManager,
  ISwapRequestManager,
  IUndoWindows,
  IUsualSetupManager,
  IVolunteerHomeManager,
  IVolunteerManager,
  IVolunteerTransferManager,
} from '../../domain/contracts/application';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import type {
  ActuallyServesRepository,
  AssignmentAuditRepository,
  AssignmentProposalApplicationRepository,
  AssignmentRepository,
  AuthorityActorRepository,
  AvailabilityCheckRepository,
  ChurchAccessRepository,
  ChurchMembershipRepository,
  ChurchProgrammeRepository,
  ChurchRepository,
  CycleRepository,
  EmailSender,
  ErrorReporter,
  EventGroupRepository,
  EventRepository,
  EventTemplateRepository,
  EventTimeBlockRepository,
  InvitationListRepository,
  InvitationVerificationCodeRepository,
  MinistryInvitationRepository,
  MinistryMembershipRepository,
  MinistryMembersRepository,
  MinistryParticipationRepository,
  MinistryRepository,
  MinistrySchedulingSettingsRepository,
  NotificationRepository,
  OutboxRepository,
  PeopleListRepository,
  PlanningEventRepository,
  PublicEventRepository,
  RedemptionIdentityGateway,
  RedemptionRepository,
  RoleRepository,
  ScheduleExportRepository,
  SchedulingScopeRepository,
  SectorRepository,
  SecurityLogRepository,
  SessionGateway,
  SetupProgressRepository,
  ShiftRepository,
  SwapRequestRepository,
  TemplatePrecedenceRepository,
  Tracing,
  UnavailableShiftRepository,
  UnitOfWork,
  UsuallyServesRepository,
  UsualSetupRepository,
  VerificationCodeInspector,
  VolunteerRepository,
  VolunteerTransferRepository,
  WebShell,
} from '../../domain/contracts/infrastructure';
import type { ArchiveBlockerAnswer } from '../../domain/contracts/infrastructure/archive-blocker-answer';
import type { MembershipSchedulingRepository } from '../../domain/contracts/infrastructure/membership-scheduling.repository';
import type { SchedulingMinistryRepository } from '../../domain/contracts/infrastructure/scheduling-ministry.repository';

export interface CompositionRootDependencies {
  config: AppConfig;
  db: typeof db;
  // Repositories
  eventRepository: EventRepository;
  eventTemplateRepository: EventTemplateRepository;
  templatePrecedenceRepository: TemplatePrecedenceRepository;
  cycleRepository: CycleRepository;
  planningEventRepository: PlanningEventRepository;
  volunteerRepository: VolunteerRepository;
  assignmentRepository: AssignmentRepository;
  swapRequestRepository: SwapRequestRepository;
  assignmentAuditRepository: AssignmentAuditRepository;
  assignmentProposalApplicationRepository: AssignmentProposalApplicationRepository;
  unavailableShiftRepository: UnavailableShiftRepository;
  availabilityCheckRepository: AvailabilityCheckRepository;
  churchRepository: ChurchRepository;
  publicEventRepository: PublicEventRepository;
  churchProgrammeRepository: ChurchProgrammeRepository;
  ministryRepository: MinistryRepository;
  invitationVerificationCodeRepository: InvitationVerificationCodeRepository;
  ministryInvitationRepository: MinistryInvitationRepository;
  redemptionRepository: RedemptionRepository;
  volunteerTransferRepository: VolunteerTransferRepository;
  securityLogRepository: SecurityLogRepository;
  outboxRepository: OutboxRepository;
  ministryParticipationRepository: MinistryParticipationRepository;
  usualSetupRepository: UsualSetupRepository;
  usuallyServesRepository: UsuallyServesRepository;
  actuallyServesRepository: ActuallyServesRepository;
  shiftRepository: ShiftRepository;
  roleRepository: RoleRepository;
  sectorRepository: SectorRepository;
  /** The Modules answering Core's archive blockers extension point, in order. */
  archiveBlockerAnswers: ArchiveBlockerAnswer[];
  scheduleExportRepository: ScheduleExportRepository;
  eventGroupRepository: EventGroupRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  eventTimeBlockRepository: EventTimeBlockRepository;
  notificationRepository: NotificationRepository;
  invitationListRepository: InvitationListRepository;
  peopleListRepository: PeopleListRepository;
  ministryMembersRepository: MinistryMembersRepository;
  setupProgressRepository: SetupProgressRepository;
  churchAccessRepository: ChurchAccessRepository;
  ministryMembershipRepository: MinistryMembershipRepository;
  membershipSchedulingRepository: MembershipSchedulingRepository;
  schedulingMinistryRepository: SchedulingMinistryRepository;
  unitOfWork: UnitOfWork;
  // Services
  emailSender: EmailSender;
  redemptionIdentityGateway: RedemptionIdentityGateway;
  /** The caller's auth session, for every route that needs one. */
  sessionGateway: SessionGateway;
  /** Non-production only; set alongside a capturing `emailSender`. */
  verificationCodeInspector: VerificationCodeInspector;
  errorReporter: ErrorReporter;
  tracing: Tracing;
  /** S3 from the env; HTTP tests inject the in-memory fake. */
  objectStorage: ObjectStorage;
  /** Schedule export files (#1242); reads the church logo from `objectStorage`. */
  typstRenderer: TypstRenderer;
  /** The deployed web's index.html; HTTP tests inject a fake. */
  webShell: WebShell;
  // Auth
  scopeRepository: SchedulingScopeRepository;
  authorityActorRepository: AuthorityActorRepository;
  authorityManager: IAuthorityManager;
  authorityGuard: IAuthorityGuard;
  churchMembershipRepository: ChurchMembershipRepository;
  activeChurchResolver: IActiveChurchResolver;
  // Managers
  eventTemplateManager: IEventTemplateManager;
  cycleManager: ICycleManager;
  planningEventManager: IPlanningEventManager;
  volunteerHomeManager: IVolunteerHomeManager;
  volunteerManager: IVolunteerManager;
  swapRequestManager: ISwapRequestManager;
  swapRequestListManager: ISwapRequestListManager;
  assignmentManager: IAssignmentManager;
  availabilityCheckManager: IAvailabilityCheckManager;
  ministryManager: IMinistryManager;
  ministryInvitationManager: IMinistryInvitationManager;
  ministryRoleManager: IMinistryRoleManager;
  sectorManager: ISectorManager;
  invitationVerificationCodeManager: IInvitationVerificationCodeManager;
  redemptionManager: IRedemptionManager;
  volunteerTransferManager: IVolunteerTransferManager;
  outboxDrainer: IOutboxDrainer;
  elapsedCycleResolver: IElapsedCycleResolver;
  /** The shared undo window (UI: Desfazer) every undoable action holds its
   * Notifications under and its undo endpoint cancels. */
  undoWindows: IUndoWindows;
  prepareManager: IPrepareManager;
  usualSetupManager: IUsualSetupManager;
  schedulingAuthority: ISchedulingAuthority;
  scheduleBuilderReader: IScheduleBuilderReader;
  assignmentProposalManager: IAssignmentProposalManager;
  scheduleReadModel: IScheduleReadModel;
  scheduleExportReader: IScheduleExportReader;
  eventGroupManager: IEventGroupManager;
  schedulePublisher: ISchedulePublisher;
  activeChurchSelectionManager: IActiveChurchSelectionManager;
  notificationManager: INotificationManager;
  invitationListManager: IInvitationListManager;
  peopleListManager: IPeopleListManager;
  ministryMembersListManager: IMinistryMembersListManager;
  setupProgressManager: ISetupProgressManager;
  churchAccessManager: IChurchAccessManager;
  churchSettingsManager: IChurchSettingsManager;
  publicChurchProfileManager: IPublicChurchProfileManager;
  publicEventManager: IPublicEventManager;
  ministryMembershipManager: IMinistryMembershipManager;
}
