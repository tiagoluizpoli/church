import { vi } from 'vitest';
import type { IAuthorityManager } from '@/domain/contracts/application/authority-manager';
import type { ActuallyServesRepository } from '@/domain/contracts/infrastructure/actually-serves.repository';
import type { AssignmentRepository } from '@/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/domain/contracts/infrastructure/assignment-audit.repository';
import type { AvailabilityCheckRepository } from '@/domain/contracts/infrastructure/availability-check.repository';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/domain/contracts/infrastructure/cycle.repository';
import type { EventRepository } from '@/domain/contracts/infrastructure/event.repository';
import type { EventTemplateRepository } from '@/domain/contracts/infrastructure/event-template.repository';
import type { EventTimeBlockRepository } from '@/domain/contracts/infrastructure/event-time-block.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '@/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { NotificationRepository } from '@/domain/contracts/infrastructure/notification.repository';
import type { PlanningEventRepository } from '@/domain/contracts/infrastructure/planning-event.repository';
import type { RoleRepository } from '@/domain/contracts/infrastructure/role.repository';
import type { SectorRepository } from '@/domain/contracts/infrastructure/sector.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '@/domain/contracts/infrastructure/swap-request.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { UnavailableShiftRepository } from '@/domain/contracts/infrastructure/unavailable-shift.repository';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';
import type { UsualSetupRepository } from '@/domain/contracts/infrastructure/usual-setup.repository';
import type { UsuallyServesRepository } from '@/domain/contracts/infrastructure/usually-serves.repository';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

// Typed repository-contract stubs for manager unit tests (#701). Every method
// is a bare `vi.fn()` with no behavior: each test configures the responses its
// scenario needs. These are not in-memory repositories and must stay that way.

/** The opaque transaction token a fake UnitOfWork hands to its work. */
export function createTransactionContextFake() {
  // The brand is compile-time only; managers pass the token through untouched.
  return {} as TransactionContext;
}

interface UnitOfWorkFakeInput {
  tx: TransactionContext;
}

export function createUnitOfWorkFake({ tx }: UnitOfWorkFakeInput) {
  // Generic methods cannot be typed through vi.fn<T>, so annotate the object.
  const unitOfWork: UnitOfWork = {
    run: vi.fn(async (work) => work(tx)),
    runWith: vi.fn(async ({ work }) => work(tx)),
  };
  return unitOfWork;
}

export function createAssignmentRepositoryFake() {
  return {
    create: vi.fn<AssignmentRepository['create']>(),
    getById: vi.fn<AssignmentRepository['getById']>(),
    findByEventTimeBlockAndVolunteer:
      vi.fn<AssignmentRepository['findByEventTimeBlockAndVolunteer']>(),
    listByEventTimeBlock: vi.fn<AssignmentRepository['listByEventTimeBlock']>(),
    listByEvent: vi.fn<AssignmentRepository['listByEvent']>(),
    listByParticipation: vi.fn<AssignmentRepository['listByParticipation']>(),
    listByParticipations: vi.fn<AssignmentRepository['listByParticipations']>(),
    listByShift: vi.fn<AssignmentRepository['listByShift']>(),
    listPublishedByVolunteer:
      vi.fn<AssignmentRepository['listPublishedByVolunteer']>(),
    listByVolunteers: vi.fn<AssignmentRepository['listByVolunteers']>(),
    listByVolunteerInRange:
      vi.fn<AssignmentRepository['listByVolunteerInRange']>(),
    listByRange: vi.fn<AssignmentRepository['listByRange']>(),
    move: vi.fn<AssignmentRepository['move']>(),
    updateStatus: vi.fn<AssignmentRepository['updateStatus']>(),
    countByVolunteerInRange:
      vi.fn<AssignmentRepository['countByVolunteerInRange']>(),
    deleteByEvent: vi.fn<AssignmentRepository['deleteByEvent']>(),
    deleteById: vi.fn<AssignmentRepository['deleteById']>(),
    countActiveAssignments:
      vi.fn<AssignmentRepository['countActiveAssignments']>(),
  } satisfies AssignmentRepository;
}

export function createAssignmentAuditRepositoryFake() {
  return {
    create: vi.fn<AssignmentAuditRepository['create']>(),
    listByCycle: vi.fn<AssignmentAuditRepository['listByCycle']>(),
    listByChurch: vi.fn<AssignmentAuditRepository['listByChurch']>(),
    listByActor: vi.fn<AssignmentAuditRepository['listByActor']>(),
    listByEvent: vi.fn<AssignmentAuditRepository['listByEvent']>(),
    hasEntrySince: vi.fn<AssignmentAuditRepository['hasEntrySince']>(),
  } satisfies AssignmentAuditRepository;
}

export function createAvailabilityCheckRepositoryFake() {
  return {
    listActiveMemberships:
      vi.fn<AvailabilityCheckRepository['listActiveMemberships']>(),
    listEligibleMemberships:
      vi.fn<AvailabilityCheckRepository['listEligibleMemberships']>(),
    createAskRecord: vi.fn<AvailabilityCheckRepository['createAskRecord']>(),
    findAskRecord: vi.fn<AvailabilityCheckRepository['findAskRecord']>(),
    stampReminded: vi.fn<AvailabilityCheckRepository['stampReminded']>(),
    setAnswerBy: vi.fn<AvailabilityCheckRepository['setAnswerBy']>(),
    listCheckMarkCounts:
      vi.fn<AvailabilityCheckRepository['listCheckMarkCounts']>(),
    listRelevantShiftTotals:
      vi.fn<AvailabilityCheckRepository['listRelevantShiftTotals']>(),
    findAnswerBy: vi.fn<AvailabilityCheckRepository['findAnswerBy']>(),
    listServedShifts: vi.fn<AvailabilityCheckRepository['listServedShifts']>(),
    listRolesWithoutHolders:
      vi.fn<AvailabilityCheckRepository['listRolesWithoutHolders']>(),
    listByCycle: vi.fn<AvailabilityCheckRepository['listByCycle']>(),
    createMany: vi.fn<AvailabilityCheckRepository['createMany']>(),
    getCheckContext: vi.fn<AvailabilityCheckRepository['getCheckContext']>(),
    listByVolunteer: vi.fn<AvailabilityCheckRepository['listByVolunteer']>(),
    countByVolunteer: vi.fn<AvailabilityCheckRepository['countByVolunteer']>(),
    listCheckShifts: vi.fn<AvailabilityCheckRepository['listCheckShifts']>(),
    listCheckShiftsByChecks:
      vi.fn<AvailabilityCheckRepository['listCheckShiftsByChecks']>(),
    listMinistryLeaderVolunteerIds:
      vi.fn<AvailabilityCheckRepository['listMinistryLeaderVolunteerIds']>(),
    confirm: vi.fn<AvailabilityCheckRepository['confirm']>(),
    listAskedCycleIds:
      vi.fn<AvailabilityCheckRepository['listAskedCycleIds']>(),
    listMembershipChecks:
      vi.fn<AvailabilityCheckRepository['listMembershipChecks']>(),
    reopenChecks: vi.fn<AvailabilityCheckRepository['reopenChecks']>(),
    moveWithdrawnChecks:
      vi.fn<AvailabilityCheckRepository['moveWithdrawnChecks']>(),
    withdrawChecks: vi.fn<AvailabilityCheckRepository['withdrawChecks']>(),
  } satisfies AvailabilityCheckRepository;
}

export function createChurchRepositoryFake() {
  return {
    getById: vi.fn<ChurchRepository['getById']>(),
    getBySlug: vi.fn<ChurchRepository['getBySlug']>(),
    listAdminUserIds: vi.fn<ChurchRepository['listAdminUserIds']>(),
    listTimeZones: vi.fn<ChurchRepository['listTimeZones']>(),
    findMemberEmail: vi.fn<ChurchRepository['findMemberEmail']>(),
    findMemberContact: vi.fn<ChurchRepository['findMemberContact']>(),
    findUserName: vi.fn<ChurchRepository['findUserName']>(),
    getSettings: vi.fn<ChurchRepository['getSettings']>(),
    saveSettings: vi.fn<ChurchRepository['saveSettings']>(),
    slugAvailability: vi.fn<ChurchRepository['slugAvailability']>(),
    saveLogoKey: vi.fn<ChurchRepository['saveLogoKey']>(),
    getAddressUsage: vi.fn<ChurchRepository['getAddressUsage']>(),
    legalDocumentHeldElsewhere:
      vi.fn<ChurchRepository['legalDocumentHeldElsewhere']>(),
    findPublicIdentityBySlug:
      vi.fn<ChurchRepository['findPublicIdentityBySlug']>(),
    findPublicAddresses: vi.fn<ChurchRepository['findPublicAddresses']>(),
    getPublicContactDetails:
      vi.fn<ChurchRepository['getPublicContactDetails']>(),
  } satisfies ChurchRepository;
}

export function createCycleRepositoryFake() {
  return {
    create: vi.fn<CycleRepository['create']>(),
    listByIds: vi.fn<CycleRepository['listByIds']>(),
    list: vi.fn<CycleRepository['list']>(),
    getById: vi.fn<CycleRepository['getById']>(),
    findOverlapping: vi.fn<CycleRepository['findOverlapping']>(),
    findAnchors: vi.fn<CycleRepository['findAnchors']>(),
    resolveElapsed: vi.fn<CycleRepository['resolveElapsed']>(),
    resolveElapsedInTimeZone:
      vi.fn<CycleRepository['resolveElapsedInTimeZone']>(),
    countByState: vi.fn<CycleRepository['countByState']>(),
    countEvents: vi.fn<CycleRepository['countEvents']>(),
    findLatestEnd: vi.fn<CycleRepository['findLatestEnd']>(),
    count: vi.fn<CycleRepository['count']>(),
    updateState: vi.fn<CycleRepository['updateState']>(),
    update: vi.fn<CycleRepository['update']>(),
    delete: vi.fn<CycleRepository['delete']>(),
    acquireChurchLock: vi.fn<CycleRepository['acquireChurchLock']>(),
  } satisfies CycleRepository;
}

export function createEventRepositoryFake() {
  return {
    listByIds: vi.fn<EventRepository['listByIds']>(),
    getById: vi.fn<EventRepository['getById']>(),
    getWithEventTimeBlocks: vi.fn<EventRepository['getWithEventTimeBlocks']>(),
    listWithEventTimeBlocks:
      vi.fn<EventRepository['listWithEventTimeBlocks']>(),
    create: vi.fn<EventRepository['create']>(),
    updateStatus: vi.fn<EventRepository['updateStatus']>(),
    update: vi.fn<EventRepository['update']>(),
  } satisfies EventRepository;
}

export function createEventTemplateRepositoryFake() {
  return {
    create: vi.fn<EventTemplateRepository['create']>(),
    update: vi.fn<EventTemplateRepository['update']>(),
    delete: vi.fn<EventTemplateRepository['delete']>(),
    list: vi.fn<EventTemplateRepository['list']>(),
    getById: vi.fn<EventTemplateRepository['getById']>(),
    getByIds: vi.fn<EventTemplateRepository['getByIds']>(),
    getUsage: vi.fn<EventTemplateRepository['getUsage']>(),
  } satisfies EventTemplateRepository;
}

export function createEventTimeBlockRepositoryFake() {
  return {
    getById: vi.fn<EventTimeBlockRepository['getById']>(),
    listByEvent: vi.fn<EventTimeBlockRepository['listByEvent']>(),
    create: vi.fn<EventTimeBlockRepository['create']>(),
    update: vi.fn<EventTimeBlockRepository['update']>(),
    deleteById: vi.fn<EventTimeBlockRepository['deleteById']>(),
    findOverlapping: vi.fn<EventTimeBlockRepository['findOverlapping']>(),
    deleteByEvent: vi.fn<EventTimeBlockRepository['deleteByEvent']>(),
  } satisfies EventTimeBlockRepository;
}

export function createMinistryRepositoryFake() {
  return {
    getById: vi.fn<MinistryRepository['getById']>(),
    listByChurch: vi.fn<MinistryRepository['listByChurch']>(),
    listPage: vi.fn<MinistryRepository['listPage']>(),
    listNeedingReviewIds: vi.fn<MinistryRepository['listNeedingReviewIds']>(),
    create: vi.fn<MinistryRepository['create']>(),
    rename: vi.fn<MinistryRepository['rename']>(),
    lockActive: vi.fn<MinistryRepository['lockActive']>(),
    listUnendedParticipationCycles:
      vi.fn<MinistryRepository['listUnendedParticipationCycles']>(),
    archive: vi.fn<MinistryRepository['archive']>(),
    listNamedInNotifications:
      vi.fn<MinistryRepository['listNamedInNotifications']>(),
  } satisfies MinistryRepository;
}

/** Every Ministry reads as `all_out` until a suite says otherwise. */
export function createMinistrySchedulingSettingsRepositoryFake() {
  return {
    listDirections: vi
      .fn<MinistrySchedulingSettingsRepository['listDirections']>()
      .mockResolvedValue(new Map()),
    saveSettings: vi.fn<MinistrySchedulingSettingsRepository['saveSettings']>(),
    setDefaultDirection:
      vi.fn<MinistrySchedulingSettingsRepository['setDefaultDirection']>(),
  } satisfies MinistrySchedulingSettingsRepository;
}

export function createMinistryParticipationRepositoryFake() {
  return {
    listScheduleLastTold: vi
      .fn<MinistryParticipationRepository['listScheduleLastTold']>()
      .mockResolvedValue([]),
    listScheduleLastToldBySchedules:
      vi.fn<
        MinistryParticipationRepository['listScheduleLastToldBySchedules']
      >(),
    listPublishedScheduleParticipations:
      vi.fn<
        MinistryParticipationRepository['listPublishedScheduleParticipations']
      >(),
    saveScheduleLastTold:
      vi.fn<MinistryParticipationRepository['saveScheduleLastTold']>(),
    getById: vi.fn<MinistryParticipationRepository['getById']>(),
    lockById: vi.fn<MinistryParticipationRepository['lockById']>(),
    lockSchedule: vi.fn<MinistryParticipationRepository['lockSchedule']>(),
    lockMinistrySchedules:
      vi.fn<MinistryParticipationRepository['lockMinistrySchedules']>(),
    create: vi.fn<MinistryParticipationRepository['create']>(),
    listByMinistryEvents:
      vi.fn<MinistryParticipationRepository['listByMinistryEvents']>(),
    createMany: vi.fn<MinistryParticipationRepository['createMany']>(),
    listByEvent: vi.fn<MinistryParticipationRepository['listByEvent']>(),
    seedParticipations:
      vi.fn<MinistryParticipationRepository['seedParticipations']>(),
    hasCycleStaffing:
      vi.fn<MinistryParticipationRepository['hasCycleStaffing']>(),
    listByMinistry: vi.fn<MinistryParticipationRepository['listByMinistry']>(),
    listByMinistries:
      vi.fn<MinistryParticipationRepository['listByMinistries']>(),
    listByIds: vi.fn<MinistryParticipationRepository['listByIds']>(),
    updateState: vi.fn<MinistryParticipationRepository['updateState']>(),
    listInclusions: vi.fn<MinistryParticipationRepository['listInclusions']>(),
    listInclusionsByParticipations:
      vi.fn<
        MinistryParticipationRepository['listInclusionsByParticipations']
      >(),
    touch: vi.fn<MinistryParticipationRepository['touch']>(),
    findAvailabilityRequestedAt:
      vi.fn<MinistryParticipationRepository['findAvailabilityRequestedAt']>(),
    listScheduleSummaries:
      vi.fn<MinistryParticipationRepository['listScheduleSummaries']>(),
    listScheduleRows:
      vi.fn<MinistryParticipationRepository['listScheduleRows']>(),
    countCurrentSchedulesByStage:
      vi.fn<MinistryParticipationRepository['countCurrentSchedulesByStage']>(),
    listScheduleServingStates:
      vi.fn<MinistryParticipationRepository['listScheduleServingStates']>(),
    listPublishedScheduleCycles:
      vi.fn<MinistryParticipationRepository['listPublishedScheduleCycles']>(),
    countScheduleLateMarks:
      vi.fn<MinistryParticipationRepository['countScheduleLateMarks']>(),
    countScheduleOpenSwapRequests:
      vi.fn<MinistryParticipationRepository['countScheduleOpenSwapRequests']>(),
    countScheduleGaps:
      vi.fn<MinistryParticipationRepository['countScheduleGaps']>(),
    countScheduleChecks:
      vi.fn<MinistryParticipationRepository['countScheduleChecks']>(),
    listCycleStaffing:
      vi.fn<MinistryParticipationRepository['listCycleStaffing']>(),
    listMinistryStaffing:
      vi.fn<MinistryParticipationRepository['listMinistryStaffing']>(),
  } satisfies MinistryParticipationRepository;
}

export function createNotificationRepositoryFake() {
  return {
    create: vi.fn<NotificationRepository['create']>(),
    list: vi.fn<NotificationRepository['list']>(),
    countUnread: vi.fn<NotificationRepository['countUnread']>(),
    markRead: vi.fn<NotificationRepository['markRead']>(),
    markAllRead: vi.fn<NotificationRepository['markAllRead']>(),
  } satisfies NotificationRepository;
}

export function createPlanningEventRepositoryFake() {
  return {
    createEvent: vi.fn<PlanningEventRepository['createEvent']>(),
    updateEvent: vi.fn<PlanningEventRepository['updateEvent']>(),
    getEvent: vi.fn<PlanningEventRepository['getEvent']>(),
    deleteEvent: vi.fn<PlanningEventRepository['deleteEvent']>(),
    listHiddenScopes: vi.fn<PlanningEventRepository['listHiddenScopes']>(),
    listCycleEvents: vi.fn<PlanningEventRepository['listCycleEvents']>(),
    listCycleCancellations:
      vi.fn<PlanningEventRepository['listCycleCancellations']>(),
    createEventTimeBlock:
      vi.fn<PlanningEventRepository['createEventTimeBlock']>(),
    listMoveScopeAssignments:
      vi.fn<PlanningEventRepository['listMoveScopeAssignments']>(),
    listMoveClashCandidates:
      vi.fn<PlanningEventRepository['listMoveClashCandidates']>(),
    lockParticipations: vi.fn<PlanningEventRepository['lockParticipations']>(),
    listScopeParticipatingMinistries:
      vi.fn<PlanningEventRepository['listScopeParticipatingMinistries']>(),
    moveEventTimeBlocks:
      vi.fn<PlanningEventRepository['moveEventTimeBlocks']>(),
    moveEventShifts: vi.fn<PlanningEventRepository['moveEventShifts']>(),
    listEventShifts: vi.fn<PlanningEventRepository['listEventShifts']>(),
    retimeEventTimeBlocks:
      vi.fn<PlanningEventRepository['retimeEventTimeBlocks']>(),
    retimeShifts: vi.fn<PlanningEventRepository['retimeShifts']>(),
    listCancellationScopeAssignments:
      vi.fn<PlanningEventRepository['listCancellationScopeAssignments']>(),
    cancelEventTimeBlock:
      vi.fn<PlanningEventRepository['cancelEventTimeBlock']>(),
    deleteScopeUnavailableShifts:
      vi.fn<PlanningEventRepository['deleteScopeUnavailableShifts']>(),
    removeLastToldAssignments:
      vi.fn<PlanningEventRepository['removeLastToldAssignments']>(),
  } satisfies PlanningEventRepository;
}

export function createRoleRepositoryFake() {
  return {
    listByIds: vi.fn<RoleRepository['listByIds']>(),
    getById: vi.fn<RoleRepository['getById']>(),
    listByMinistry: vi.fn<RoleRepository['listByMinistry']>(),
    listActiveByMinistry: vi.fn<RoleRepository['listActiveByMinistry']>(),
    countActiveByMinistry: vi.fn<RoleRepository['countActiveByMinistry']>(),
    create: vi.fn<RoleRepository['create']>(),
    rename: vi.fn<RoleRepository['rename']>(),
    lockActiveForUse: vi.fn<RoleRepository['lockActiveForUse']>(),
    lockActiveForArchive: vi.fn<RoleRepository['lockActiveForArchive']>(),
    archive: vi.fn<RoleRepository['archive']>(),
  } satisfies RoleRepository;
}

export function createSectorRepositoryFake() {
  return {
    listByMinistry: vi.fn<SectorRepository['listByMinistry']>(),
    countActiveByMinistry: vi.fn<SectorRepository['countActiveByMinistry']>(),
    getById: vi.fn<SectorRepository['getById']>(),
    lockActive: vi.fn<SectorRepository['lockActive']>(),
    create: vi.fn<SectorRepository['create']>(),
    rename: vi.fn<SectorRepository['rename']>(),
    lockActiveForArchive: vi.fn<SectorRepository['lockActiveForArchive']>(),
    markArchived: vi.fn<SectorRepository['markArchived']>(),
  } satisfies SectorRepository;
}

export function createShiftRepositoryFake() {
  return {
    listConflictFacts: vi
      .fn<ShiftRepository['listConflictFacts']>()
      .mockResolvedValue([]),
    listByIds: vi.fn<ShiftRepository['listByIds']>(),
    createMany: vi.fn<ShiftRepository['createMany']>(),
    createForEventTimeBlock:
      vi.fn<ShiftRepository['createForEventTimeBlock']>(),
    getById: vi.fn<ShiftRepository['getById']>(),
    listByParticipation: vi.fn<ShiftRepository['listByParticipation']>(),
    listByParticipations: vi.fn<ShiftRepository['listByParticipations']>(),
    listByEventTimeBlock: vi.fn<ShiftRepository['listByEventTimeBlock']>(),
    update: vi.fn<ShiftRepository['update']>(),
    deleteById: vi.fn<ShiftRepository['deleteById']>(),
    deleteByEventTimeBlock: vi.fn<ShiftRepository['deleteByEventTimeBlock']>(),
    saveRequirement: vi.fn<ShiftRepository['saveRequirement']>(),
    deleteRequirements: vi.fn<ShiftRepository['deleteRequirements']>(),
    listRequirementsByParticipation:
      vi.fn<ShiftRepository['listRequirementsByParticipation']>(),
    listRequirementsByParticipations:
      vi.fn<ShiftRepository['listRequirementsByParticipations']>(),
    listRequirementsByEventTimeBlocks: vi
      .fn<ShiftRepository['listRequirementsByEventTimeBlocks']>()
      .mockResolvedValue([]),
    listRequirementsByIds: vi
      .fn<ShiftRepository['listRequirementsByIds']>()
      .mockResolvedValue([]),
    getRequirementForShift: vi.fn<ShiftRepository['getRequirementForShift']>(),
  } satisfies ShiftRepository;
}

export function createSwapRequestRepositoryFake() {
  return {
    create: vi.fn<SwapRequestRepository['create']>(),
    listForLeader: vi
      .fn<SwapRequestRepository['listForLeader']>()
      .mockResolvedValue([]),
    findOpenByAssignment: vi
      .fn<SwapRequestRepository['findOpenByAssignment']>()
      .mockResolvedValue(null),
    findLatestByAssignment: vi
      .fn<SwapRequestRepository['findLatestByAssignment']>()
      .mockResolvedValue(null),
    findLatestKeptAt: vi
      .fn<SwapRequestRepository['findLatestKeptAt']>()
      .mockResolvedValue(null),
    listOpenAssignmentIds: vi
      .fn<SwapRequestRepository['listOpenAssignmentIds']>()
      .mockResolvedValue([]),
    closeOpenByAssignment:
      vi.fn<SwapRequestRepository['closeOpenByAssignment']>(),
    listReplacementAssignmentIds: vi
      .fn<SwapRequestRepository['listReplacementAssignmentIds']>()
      .mockResolvedValue([]),
    findReplacementCover: vi
      .fn<SwapRequestRepository['findReplacementCover']>()
      .mockResolvedValue(null),
    markReplacement: vi.fn<SwapRequestRepository['markReplacement']>(),
    clearReplacement: vi.fn<SwapRequestRepository['clearReplacement']>(),
    findById: vi
      .fn<SwapRequestRepository['findById']>()
      .mockResolvedValue(null),
    closeOpenById: vi.fn<SwapRequestRepository['closeOpenById']>(),
    reopenUndone: vi.fn<SwapRequestRepository['reopenUndone']>(),
    setMarkIfOpen: vi.fn<SwapRequestRepository['setMarkIfOpen']>(),
    clearOwnMarkIfOpen: vi.fn<SwapRequestRepository['clearOwnMarkIfOpen']>(),
    findForLeader: vi.fn<SwapRequestRepository['findForLeader']>(),
  } satisfies SwapRequestRepository;
}

export function createUnavailableShiftRepositoryFake() {
  return {
    listByVolunteerForEvent:
      vi.fn<UnavailableShiftRepository['listByVolunteerForEvent']>(),
    listByVolunteers: vi.fn<UnavailableShiftRepository['listByVolunteers']>(),
    listByParticipation:
      vi.fn<UnavailableShiftRepository['listByParticipation']>(),
    listByParticipations:
      vi.fn<UnavailableShiftRepository['listByParticipations']>(),
    listUnavailableShiftsByCheck:
      vi.fn<UnavailableShiftRepository['listUnavailableShiftsByCheck']>(),
    listUnavailableShiftsByChecks:
      vi.fn<UnavailableShiftRepository['listUnavailableShiftsByChecks']>(),
    replaceUnavailableShiftsForCheck:
      vi.fn<UnavailableShiftRepository['replaceUnavailableShiftsForCheck']>(),
  } satisfies UnavailableShiftRepository;
}

export function createUsualSetupRepositoryFake() {
  return {
    listByMinistry: vi.fn<UsualSetupRepository['listByMinistry']>(),
    listByChurch: vi.fn<UsualSetupRepository['listByChurch']>(),
    upsertBlock: vi.fn<UsualSetupRepository['upsertBlock']>(),
  } satisfies UsualSetupRepository;
}

export function createUsuallyServesRepositoryFake() {
  return {
    set: vi.fn<UsuallyServesRepository['set']>(),
  } satisfies UsuallyServesRepository;
}

export function createActuallyServesRepositoryFake() {
  return {
    copyUsual: vi.fn<ActuallyServesRepository['copyUsual']>(),
    add: vi.fn<ActuallyServesRepository['add']>(),
    remove: vi.fn<ActuallyServesRepository['remove']>(),
  } satisfies ActuallyServesRepository;
}

export function createVolunteerRepositoryFake() {
  return {
    getById: vi.fn<VolunteerRepository['getById']>(),
    findByUserId: vi.fn<VolunteerRepository['findByUserId']>(),
    hasMembershipInMinistry:
      vi.fn<VolunteerRepository['hasMembershipInMinistry']>(),
    hasRoleQualification: vi.fn<VolunteerRepository['hasRoleQualification']>(),
    listQualifiedForRole: vi.fn<VolunteerRepository['listQualifiedForRole']>(),
    listQualifiedForRoles:
      vi.fn<VolunteerRepository['listQualifiedForRoles']>(),
    updateStatus: vi.fn<VolunteerRepository['updateStatus']>(),
    findByUserIdGlobally: vi.fn<VolunteerRepository['findByUserIdGlobally']>(),
    hasLeadershipInMinistry:
      vi.fn<VolunteerRepository['hasLeadershipInMinistry']>(),
    listLedMinistries: vi.fn<VolunteerRepository['listLedMinistries']>(),
    listByIds: vi.fn<VolunteerRepository['listByIds']>(),
    listMemberMinistryIds:
      vi.fn<VolunteerRepository['listMemberMinistryIds']>(),
    listMinistryMemberships:
      vi.fn<VolunteerRepository['listMinistryMemberships']>(),
    listActiveLeaderUserIds:
      vi.fn<VolunteerRepository['listActiveLeaderUserIds']>(),
    listActiveMinistryLeaderships:
      vi.fn<VolunteerRepository['listActiveMinistryLeaderships']>(),
  } satisfies VolunteerRepository;
}

export function createAuthorityManagerFake() {
  return {
    decideAuthority: vi.fn<IAuthorityManager['decideAuthority']>(async () => ({
      allowed: true,
    })),
  };
}
