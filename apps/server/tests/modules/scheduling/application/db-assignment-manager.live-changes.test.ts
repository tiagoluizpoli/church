import { appConfig } from '@church/app-config';
import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { Event } from '@/modules/core/domain/entities/event';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { DbAssignmentManager } from '@/modules/scheduling/application/db-assignment-manager';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { AvailabilityCheckId } from '@/modules/scheduling/domain/branded-ids/availability-check-id';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { ShiftRequirementId } from '@/modules/scheduling/domain/branded-ids/shift-requirement-id';
import { Assignment } from '@/modules/scheduling/domain/entities/assignment';
import { MinistryParticipation } from '@/modules/scheduling/domain/entities/ministry-participation';
import { Shift } from '@/modules/scheduling/domain/entities/shift';
import { ShiftRequirement } from '@/modules/scheduling/domain/entities/shift-requirement';
import { UnavailableShift } from '@/modules/scheduling/domain/entities/unavailable-shift';
import { buildAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';
import { createChurchNotificationsSpy } from '@/tests/test-support/church-notifications-spy';
import { passThroughInboxPage } from '@/tests/test-support/inbox-page-rewording';
import { buildParticipationModules } from '@/tests/test-support/participation-modules';
import {
  createActuallyServesRepositoryFake,
  createAssignmentAuditRepositoryFake,
  createAssignmentRepositoryFake,
  createAuthorityManagerFake,
  createAvailabilityCheckRepositoryFake,
  createChurchRepositoryFake,
  createCycleRepositoryFake,
  createEventRepositoryFake,
  createEventTemplateRepositoryFake,
  createEventTimeBlockRepositoryFake,
  createMinistryParticipationRepositoryFake,
  createMinistryRepositoryFake,
  createMinistrySchedulingSettingsRepositoryFake,
  createNotificationRepositoryFake,
  createPlanningEventRepositoryFake,
  createRoleRepositoryFake,
  createSectorRepositoryFake,
  createShiftRepositoryFake,
  createSwapRequestRepositoryFake,
  createTransactionContextFake,
  createUnavailableShiftRepositoryFake,
  createUnitOfWorkFake,
  createUsuallyServesRepositoryFake,
  createUsualSetupRepositoryFake,
  createVolunteerRepositoryFake,
} from '@/tests/test-support/repository-contract-fakes';
import {
  createSchedulePublishedNoticesFake,
  createSwapRequestCoverNoticesFake,
} from '@/tests/test-support/swap-request-cover-notices';
import { buildVolunteerManagers } from '@/tests/test-support/volunteer-managers';

const churchId = ChurchId.from('church');
const shiftId = ShiftId.from('shift');
const requirementId = ShiftRequirementId.from({ raw: 'requirement' });
const volunteerId = VolunteerId.from('volunteer');
const replacementId = VolunteerId.from('replacement');
const assignmentId = AssignmentId.from('assignment');
const actorId = UserId.from('actor');
const ministryId = MinistryId.from('ministry');
const start = parseInstant({ value: '2099-01-01T09:00:00Z' });
const end = parseInstant({ value: '2099-01-01T10:00:00Z' });

function createHarness() {
  const tx = createTransactionContextFake();
  const shift = new Shift({
    id: shiftId,
    props: {
      churchId,
      participationId: MinistryParticipationId.from('participation'),
      eventTimeBlockId: EventTimeBlockId.from('block'),
      startTime: start,
      endTime: end,
    },
  });
  const requirement = new ShiftRequirement({
    id: requirementId,
    props: {
      churchId,
      eventTimeBlockId: EventTimeBlockId.from('block'),
      participationId: MinistryParticipationId.from('participation'),
      shiftId,
      roleId: RoleId.from('role'),
      sectorId: SectorId.from('sector'),
      sectorName: 'Sector',
      peopleNeeded: 1,
    },
  });
  const participation = new MinistryParticipation({
    id: MinistryParticipationId.from('participation'),
    props: {
      churchId,
      ministryId,
      eventId: EventId.from('event'),
      state: 'assigning',
    },
  });
  const assignment = new Assignment({
    id: assignmentId,
    props: {
      churchId,
      eventTimeBlockId: EventTimeBlockId.from('block'),
      participationId: MinistryParticipationId.from('participation'),
      shiftId,
      volunteerId,
      roleId: RoleId.from('role'),
      shiftRequirementId: requirementId,
      status: 'pending',
    },
  });
  const assignmentRepo = createAssignmentRepositoryFake();
  assignmentRepo.create.mockImplementation(
    async ({ input }) =>
      new Assignment({
        id: AssignmentId.from('new-assignment'),
        props: {
          churchId,
          eventTimeBlockId: EventTimeBlockId.from('block'),
          participationId: MinistryParticipationId.from('participation'),
          shiftId,
          volunteerId: input.volunteerId,
          roleId: RoleId.from('role'),
          shiftRequirementId: requirementId,
          status: 'pending',
        },
      }),
  );
  assignmentRepo.getById.mockImplementation(async () => assignment);
  assignmentRepo.listByShift.mockImplementation(async () => []);
  assignmentRepo.listByVolunteerInRange.mockImplementation(async () => []);
  const auditRepo = createAssignmentAuditRepositoryFake();
  const shiftRepository = createShiftRepositoryFake();
  shiftRepository.getById.mockImplementation(async () => shift);
  shiftRepository.getRequirementForShift.mockImplementation(
    async () => requirement,
  );
  const participationRepository = createMinistryParticipationRepositoryFake();
  participationRepository.getById.mockImplementation(async () => participation);
  participationRepository.lockById.mockImplementation(
    async () => participation,
  );
  const volunteerRepository = createVolunteerRepositoryFake();
  volunteerRepository.hasMembershipInMinistry.mockImplementation(
    async () => true,
  );
  volunteerRepository.hasRoleQualification.mockImplementation(async () => true);
  const unavailableShiftRepository = createUnavailableShiftRepositoryFake();
  unavailableShiftRepository.listByVolunteers.mockImplementation(
    async () => [],
  );
  const cycleRepository = createCycleRepositoryFake();
  const notificationRepo = createNotificationRepositoryFake();
  const eventRepo = createEventRepositoryFake();
  const ministryRepo = createMinistryRepositoryFake();
  const roleRepo = createRoleRepositoryFake();
  const availabilityCheckRepo = createAvailabilityCheckRepositoryFake();
  const eventRepository = createPlanningEventRepositoryFake();
  const eventTimeBlockRepository = createEventTimeBlockRepositoryFake();
  eventRepo.getById.mockResolvedValue(
    new Event({
      id: EventId.from('event'),
      props: {
        churchId,
        cycleId: CycleId.from('cycle'),
        title: 'Service',
        start,
        end,
      },
    }),
  );
  eventTimeBlockRepository.getById.mockResolvedValue(
    new EventTimeBlock({
      id: EventTimeBlockId.from('block'),
      props: {
        churchId,
        eventId: EventId.from('event'),
        startTime: start,
        endTime: end,
      },
    }),
  );
  const usualSetupRepository = createUsualSetupRepositoryFake();
  const eventTemplateRepository = createEventTemplateRepositoryFake();
  const sectorRepository = createSectorRepositoryFake();
  const unitOfWork = createUnitOfWorkFake({ tx });
  const manager = new DbAssignmentManager({
    assignmentRepo,
    auditRepo,
    shiftRepository,
    participationRepository,
    cycleRepository,
    ...buildAssignmentLifecycle({
      assignmentRepository: assignmentRepo,
      auditRepository: auditRepo,
      swapRequestRepository: createSwapRequestRepositoryFake(),
      participationRepository,
      shiftRepository,
      eventRepository: eventRepo,
      eventTimeBlockRepository,
      volunteerRepository,
      unavailableShiftRepository,
    }),
    swapRequestCoverNotices: createSwapRequestCoverNoticesFake(),
    schedulePublishedNotices: createSchedulePublishedNoticesFake(),
    unitOfWork,
  });
  const notifications = createChurchNotificationsSpy();
  const participationModules = buildParticipationModules({
    ministrySchedulingSettingsRepository:
      createMinistrySchedulingSettingsRepositoryFake(),
    availabilityCheckRepository: availabilityCheckRepo,
    participationRepository,
    shiftRepository,
    assignmentRepository: assignmentRepo,
    assignmentLifecycle: {} as never,
    proposalApplicationRepository: {} as never,
    unavailableShiftRepository,
    volunteerRepository,
    cycleRepository,
    eventRepository,
    eventTimeBlockRepository,
    usualSetupRepository,
    usuallyServesRepository: createUsuallyServesRepositoryFake(),
    actuallyServesRepository: createActuallyServesRepositoryFake(),
    eventTemplateRepository,
    sectorRepository,
    ministryRepository: ministryRepo,
    roleRepository: roleRepo,
    notifications,
    churchRepository: {} as never,
    swapRequestRepo: createSwapRequestRepositoryFake(),
    staffingSeeder: {} as never,
    unitOfWork,
  });
  const { volunteerHomeManager } = buildVolunteerManagers({
    swapRequestRepo: createSwapRequestRepositoryFake(),
    volunteerRepo: volunteerRepository,
    assignmentRepo,
    shiftRepo: shiftRepository,
    participationRepo: participationRepository,
    unavailableShiftRepo: unavailableShiftRepository,
    unitOfWork,
    config: appConfig,
    notificationRepo,
    notificationKinds: passThroughInboxPage,
    cycleRepo: cycleRepository,
    eventRepo,
    ministryRepo,
    roleRepo,
    availabilityCheckRepo,
    churchRepo: createChurchRepositoryFake(),
    authorityManager: createAuthorityManagerFake(),
  });
  return {
    manager,
    volunteerHomeManager,
    participationModules,
    requirement,
    notifications,
    assignmentRepo,
    auditRepo,
    shiftRepository,
    participationRepository,
    volunteerRepository,
    unavailableShiftRepository,
    cycleRepository,
    assignment,
    notificationRepo,
    notificationKinds: passThroughInboxPage,
    shift,
    tx,
  };
}

const createInput = {
  churchId,
  shiftId,
  shiftRequirementId: requirementId,
  volunteerId,
  actorId,
};

describe('live assignment changes', () => {
  it('reports the reopened participation after cancellation', async () => {
    const f = createHarness();
    f.shiftRepository.listRequirementsByParticipation.mockResolvedValue([
      f.requirement,
    ]);
    f.assignmentRepo.listByParticipation
      .mockResolvedValueOnce([f.assignment])
      .mockResolvedValueOnce([]);
    const participationId = MinistryParticipationId.from('participation');
    const before = await f.participationModules.scheduleReadModel.getCompletion(
      {
        churchId,
        participationId,
      },
    );
    const after = await f.participationModules.scheduleReadModel.getCompletion({
      churchId,
      participationId,
    });
    expect(before).toMatchObject({
      assignedCount: 1,
      peopleNeeded: 1,
      completionPercent: 100,
    });
    expect(after).toMatchObject({
      assignedCount: 0,
      peopleNeeded: 1,
      completionPercent: 0,
    });
    expect(f.notifications.enqueue).not.toHaveBeenCalled();
  });
  it('creates a pending assignment and requests an audit even with the audit panel parked', async () => {
    const f = createHarness();
    expect(appConfig.parked.auditPanel).toBe(false);
    const result = await f.manager.createParticipationAssignment(createInput);
    expect(result.assignment).toMatchObject({
      shiftId,
      eventTimeBlockId: EventTimeBlockId.from('block'),
      participationId: MinistryParticipationId.from('participation'),
      status: 'pending',
      volunteerId,
    });
    expect(result.warnings).toEqual([]);
    expect(f.auditRepo.create).toHaveBeenCalledWith({
      churchId,
      input: { assignmentId: result.assignment.id, actorId, action: 'created' },
      tx: f.tx,
    });
    expect(f.assignmentRepo.create).toHaveBeenCalledWith({
      churchId,
      input: {
        shiftId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        participationId: MinistryParticipationId.from('participation'),
        shiftRequirementId: requirementId,
        volunteerId,
        status: 'pending',
        assignedBy: actorId,
      },
      tx: f.tx,
    });
  });
  it('rejects volunteers outside the ministry', async () => {
    const f = createHarness();
    f.volunteerRepository.hasMembershipInMinistry.mockResolvedValue(false);
    await expect(
      f.manager.createParticipationAssignment(createInput),
    ).rejects.toMatchObject({ reason: 'NOT_IN_MINISTRY' });
    expect(f.assignmentRepo.create).not.toHaveBeenCalled();
  });
  it('refuses missing qualification', async () => {
    const f = createHarness();
    f.volunteerRepository.hasRoleQualification.mockResolvedValue(false);
    await expect(
      f.manager.createParticipationAssignment(createInput),
    ).rejects.toMatchObject({ reason: 'NOT_QUALIFIED' });
  });
  it('returns an unavailability warning', async () => {
    const f = createHarness();
    f.unavailableShiftRepository.listByVolunteers.mockResolvedValue([
      new UnavailableShift({
        props: {
          churchId,
          availabilityCheckId: AvailabilityCheckId.from('check'),
          shiftId,
          volunteerId,
          shiftStartTime: start,
          shiftEndTime: end,
        },
      }),
    ]);
    const result = await f.manager.createParticipationAssignment(createInput);
    expect(result.warnings).toEqual([
      expect.objectContaining({ type: 'UNAVAILABLE' }),
    ]);
  });
  it('reassigns the same shift and requirement and requests both audit entries', async () => {
    const f = createHarness();
    const result = await f.manager.reassignParticipationAssignment({
      churchId,
      assignmentId,
      volunteerId: replacementId,
      actorId,
    });
    expect(result.assignment).toMatchObject({
      shiftId,
      roleId: RoleId.from('role'),
      shiftRequirementId: requirementId,
      volunteerId: replacementId,
    });
    expect(f.assignmentRepo.deleteById).toHaveBeenCalledWith({
      churchId,
      assignmentId,
      tx: f.tx,
    });
    expect(f.auditRepo.create).toHaveBeenNthCalledWith(1, {
      churchId,
      input: { assignmentId: result.assignment.id, actorId, action: 'created' },
      tx: f.tx,
    });
    expect(f.auditRepo.create).toHaveBeenNthCalledWith(2, {
      churchId,
      input: { assignmentId: result.assignment.id, actorId, action: 'updated' },
      tx: f.tx,
    });
  });
  it('requests audit before deletion in the same transaction', async () => {
    const f = createHarness();
    await f.manager.deleteAssignment({ churchId, assignmentId, actorId });
    expect(f.auditRepo.create).toHaveBeenCalledWith({
      churchId,
      input: { assignmentId, actorId, action: 'deleted' },
      tx: f.tx,
    });
    expect(f.assignmentRepo.deleteById).toHaveBeenCalledWith({
      churchId,
      assignmentId,
      tx: f.tx,
    });
    expect(f.auditRepo.create.mock.invocationCallOrder[0]).toBeLessThan(
      f.assignmentRepo.deleteById.mock.invocationCallOrder[0] ?? 0,
    );
  });
  it('checks the cycle before listing its audit', async () => {
    const f = createHarness();
    const cycleId = CycleId.from('cycle');
    f.auditRepo.listByCycle.mockResolvedValue([]);
    await expect(
      f.manager.listAuditLogForCycle({ churchId, cycleId, ministryId }),
    ).resolves.toEqual([]);
    expect(f.cycleRepository.getById).toHaveBeenCalledWith({
      churchId,
      cycleId,
    });
    expect(f.auditRepo.listByCycle).toHaveBeenCalledWith({
      churchId,
      cycleId,
      ministryId,
    });
  });
});
