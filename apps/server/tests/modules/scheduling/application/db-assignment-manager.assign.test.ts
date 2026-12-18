import { appConfig } from '@church/app-config';
import { parseCalendarDay, parseInstant, setTestClock } from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { Church } from '@/modules/core/domain/entities/church';
import { Cycle } from '@/modules/core/domain/entities/cycle';
import { Event } from '@/modules/core/domain/entities/event';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { Ministry } from '@/modules/core/domain/entities/ministry';
import { Role } from '@/modules/core/domain/entities/role';
import { Volunteer } from '@/modules/core/domain/entities/volunteer';
import { DbAssignmentManager } from '@/modules/scheduling/application/db-assignment-manager';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { AvailabilityCheckId } from '@/modules/scheduling/domain/branded-ids/availability-check-id';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { ShiftRequirementId } from '@/modules/scheduling/domain/branded-ids/shift-requirement-id';
import type {
  MinistrySchedule,
  MinistryScheduleFilters,
} from '@/modules/scheduling/domain/contracts/application/volunteer-manager';
import { Assignment } from '@/modules/scheduling/domain/entities/assignment';
import { AvailabilityCheck } from '@/modules/scheduling/domain/entities/availability-check';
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
const ministryId = MinistryId.from('ministry');
const participationId = MinistryParticipationId.from('participation');
const cycleId = CycleId.from('cycle');
const shiftId = ShiftId.from('shift');
const volunteerId = VolunteerId.from('volunteer');
const actorId = UserId.from('actor');
const shiftRequirementId = ShiftRequirementId.from({ raw: 'requirement' });
const start = parseInstant({ value: '2026-08-10T09:00:00Z' });
const end = parseInstant({ value: '2026-08-10T10:00:00Z' });

function createHarness() {
  const assignmentRepository = createAssignmentRepositoryFake();
  const assignmentAuditRepository = createAssignmentAuditRepositoryFake();
  const shiftRepository = createShiftRepositoryFake();
  const ministryParticipationRepository =
    createMinistryParticipationRepositoryFake();
  const volunteerRepository = createVolunteerRepositoryFake();
  const unavailableShiftRepository = createUnavailableShiftRepositoryFake();
  const cycleRepository = createCycleRepositoryFake();
  const churchRepository = createChurchRepositoryFake();
  const planningEventRepository = createPlanningEventRepositoryFake();
  const eventTimeBlockRepository = createEventTimeBlockRepositoryFake();
  const ministryRepository = createMinistryRepositoryFake();
  const usualSetupRepository = createUsualSetupRepositoryFake();
  const eventTemplateRepository = createEventTemplateRepositoryFake();
  const roleRepository = createRoleRepositoryFake();
  const sectorRepository = createSectorRepositoryFake();
  const notificationRepository = createNotificationRepositoryFake();
  const eventRepository = createEventRepositoryFake();
  const availabilityCheckRepository = createAvailabilityCheckRepositoryFake();
  const tx = createTransactionContextFake();
  const unitOfWork = createUnitOfWorkFake({ tx });
  const notifications = createChurchNotificationsSpy();
  const participation = new MinistryParticipation({
    id: participationId,
    props: {
      churchId,
      ministryId,
      eventId: EventId.from('event'),
      state: 'availability_requested',
    },
  });
  const shift = new Shift({
    id: shiftId,
    props: {
      churchId,
      participationId,
      eventTimeBlockId: EventTimeBlockId.from('block'),
      startTime: start,
      endTime: end,
      label: 'Morning',
    },
  });
  const requirement = new ShiftRequirement({
    id: shiftRequirementId,
    props: {
      churchId,
      participationId,
      eventTimeBlockId: EventTimeBlockId.from('block'),
      shiftId,
      roleId: RoleId.from('role'),
      sectorId: SectorId.from('sector'),
      sectorName: 'Alpha',
      peopleNeeded: 1,
    },
  });
  const assignment = new Assignment({
    id: AssignmentId.from('assignment'),
    props: {
      churchId,
      participationId,
      eventTimeBlockId: EventTimeBlockId.from('block'),
      shiftId,
      volunteerId,
      roleId: RoleId.from('role'),
      shiftRequirementId,
      status: 'pending',
    },
  });
  const volunteer = new Volunteer({
    id: volunteerId,
    props: { churchId, userId: UserId.from('user'), name: 'Alice Alpha' },
  });
  const event = new Event({
    id: EventId.from('event'),
    props: { churchId, cycleId, title: 'Service', start, end },
  });
  const ministry = new Ministry({
    id: ministryId,
    props: { churchId, name: 'Welcome' },
  });
  cycleRepository.listByIds.mockResolvedValue([]);
  churchRepository.getById.mockResolvedValue(
    new Church({
      id: churchId,
      props: { name: 'Church', slug: 'church', timezone: 'UTC' },
    }),
  );
  cycleRepository.getById.mockResolvedValue(
    new Cycle({
      id: cycleId,
      props: {
        churchId,
        name: 'Cycle',
        startDate: parseCalendarDay({ value: '2026-08-01' }),
        endDate: parseCalendarDay({ value: '2026-08-31' }),
        state: 'open',
      },
    }),
  );
  roleRepository.getById.mockResolvedValue(
    new Role({
      id: RoleId.from('role'),
      props: { churchId, ministryId, name: 'Greeter' },
    }),
  );
  shiftRepository.listByParticipation.mockResolvedValue([shift]);
  shiftRepository.getById.mockResolvedValue(shift);
  shiftRepository.getRequirementForShift.mockResolvedValue(requirement);
  shiftRepository.listRequirementsByParticipation.mockResolvedValue([
    requirement,
  ]);
  ministryParticipationRepository.getById.mockResolvedValue(participation);
  ministryParticipationRepository.lockById.mockResolvedValue(participation);
  ministryParticipationRepository.lockSchedule.mockResolvedValue([
    participation,
  ]);
  volunteerRepository.hasMembershipInMinistry.mockResolvedValue(true);
  volunteerRepository.hasRoleQualification.mockResolvedValue(true);
  volunteerRepository.listQualifiedForRole.mockResolvedValue([volunteer]);
  volunteerRepository.listQualifiedForRoles.mockResolvedValue(
    new Map([[RoleId.from('role'), [volunteer]]]),
  );
  volunteerRepository.listMinistryMemberships.mockResolvedValue([]);
  volunteerRepository.listByIds.mockResolvedValue([volunteer]);
  assignmentRepository.listByShift.mockResolvedValue([]);
  assignmentRepository.listByVolunteers.mockResolvedValue([]);
  assignmentRepository.listByVolunteerInRange.mockResolvedValue([]);
  assignmentRepository.listByParticipation.mockResolvedValue([assignment]);
  assignmentRepository.create.mockResolvedValue(assignment);
  unavailableShiftRepository.listByVolunteers.mockResolvedValue([]);
  planningEventRepository.getEvent.mockResolvedValue(event);
  availabilityCheckRepository.listActiveMemberships.mockResolvedValue([]);
  availabilityCheckRepository.listByCycle.mockResolvedValue([]);
  planningEventRepository.listCycleEvents.mockResolvedValue([
    { event, eventTimeBlocks: [] },
  ]);
  ministryRepository.getById.mockResolvedValue(ministry);
  eventRepository.getById.mockResolvedValue(event);
  eventTimeBlockRepository.getById.mockResolvedValue(
    new EventTimeBlock({
      id: EventTimeBlockId.from('block'),
      props: { churchId, eventId: event.id, startTime: start, endTime: end },
    }),
  );
  const participationModules = buildParticipationModules({
    ministrySchedulingSettingsRepository:
      createMinistrySchedulingSettingsRepositoryFake(),
    availabilityCheckRepository,
    participationRepository: ministryParticipationRepository,
    shiftRepository,
    eventRepository: planningEventRepository,
    assignmentRepository,
    assignmentLifecycle: {} as never,
    proposalApplicationRepository: {} as never,
    unavailableShiftRepository,
    eventTimeBlockRepository,
    volunteerRepository,
    ministryRepository,
    usualSetupRepository,
    usuallyServesRepository: createUsuallyServesRepositoryFake(),
    actuallyServesRepository: createActuallyServesRepositoryFake(),
    eventTemplateRepository,
    cycleRepository,
    roleRepository,
    sectorRepository,
    notifications,
    churchRepository,
    swapRequestRepo: createSwapRequestRepositoryFake(),
    staffingSeeder: {} as never,
    unitOfWork,
  });
  const assignmentManager = new DbAssignmentManager({
    assignmentRepo: assignmentRepository,
    auditRepo: assignmentAuditRepository,
    shiftRepository,
    participationRepository: ministryParticipationRepository,
    cycleRepository,
    ...buildAssignmentLifecycle({
      assignmentRepository,
      auditRepository: assignmentAuditRepository,
      swapRequestRepository: createSwapRequestRepositoryFake(),
      participationRepository: ministryParticipationRepository,
      shiftRepository,
      eventRepository,
      eventTimeBlockRepository,
      volunteerRepository,
      unavailableShiftRepository,
    }),
    swapRequestCoverNotices: createSwapRequestCoverNoticesFake(),
    schedulePublishedNotices: createSchedulePublishedNoticesFake(),
    unitOfWork,
  });
  const { volunteerManager } = buildVolunteerManagers({
    swapRequestRepo: createSwapRequestRepositoryFake(),
    volunteerRepo: volunteerRepository,
    assignmentRepo: assignmentRepository,
    unavailableShiftRepo: unavailableShiftRepository,
    notificationRepo: notificationRepository,
    notificationKinds: passThroughInboxPage,
    cycleRepo: cycleRepository,
    eventRepo: eventRepository,
    shiftRepo: shiftRepository,
    ministryRepo: ministryRepository,
    participationRepo: ministryParticipationRepository,
    roleRepo: roleRepository,
    availabilityCheckRepo: availabilityCheckRepository,
    churchRepo: churchRepository,
    authorityManager: createAuthorityManagerFake(),
    unitOfWork,
    config: appConfig,
  });
  return {
    participationModules,
    availabilityCheckRepository,
    assignmentManager,
    volunteerManager,
    participation,
    shift,
    requirement,
    assignment,
    volunteer,
    event,
    ministry,
    shiftRepository,
    ministryParticipationRepository,
    volunteerRepository,
    ministryRepository,
    assignmentRepository,
    unavailableShiftRepository,
    planningEventRepository,
    eventRepository,
    roleRepository,
    notifications,
    tx,
  };
}

describe('Assignment and publication managers', () => {
  beforeEach(() =>
    setTestClock({ instant: parseInstant({ value: '2026-08-01T00:00:00Z' }) }),
  );
  it('caps completion per requirement and excludes cancelled assignments', async () => {
    const f = createHarness();
    const beta = new ShiftRequirement({
      id: ShiftRequirementId.from({ raw: 'beta' }),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        roleId: RoleId.from('role'),
        sectorId: SectorId.from('beta-sector'),
        sectorName: 'Beta',
        peopleNeeded: 1,
      },
    });
    const extra = new Assignment({
      id: AssignmentId.from('extra'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        volunteerId: VolunteerId.from('other'),
        roleId: RoleId.from('role'),
        shiftRequirementId,
        status: 'pending',
      },
    });
    const cancelledAlso = new Assignment({
      id: AssignmentId.from('cancelled'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        volunteerId: VolunteerId.from('third'),
        roleId: RoleId.from('role'),
        shiftRequirementId: ShiftRequirementId.from({ raw: 'beta' }),
        status: 'cancelled',
      },
    });
    const cancelled = new Assignment({
      id: AssignmentId.from('cancelled'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        volunteerId: VolunteerId.from('fourth'),
        roleId: RoleId.from('role'),
        shiftRequirementId: ShiftRequirementId.from({ raw: 'beta' }),
        status: 'cancelled',
      },
    });
    f.shiftRepository.listRequirementsByParticipation.mockResolvedValue([
      f.requirement,
      beta,
    ]);
    f.assignmentRepository.listByParticipation.mockResolvedValue([
      f.assignment,
      extra,
      cancelledAlso,
      cancelled,
    ]);
    await expect(
      f.participationModules.scheduleReadModel.getCompletion({
        churchId,
        participationId,
      }),
    ).resolves.toMatchObject({
      peopleNeeded: 2,
      assignedCount: 2,
      completionPercent: 50,
    });
  });

  it('creates a pending assignment for the requested requirement and starts assigning', async () => {
    const f = createHarness();
    const result = await f.assignmentManager.createParticipationAssignment({
      churchId,
      shiftId,
      volunteerId,
      shiftRequirementId,
      actorId,
    });
    expect(result.assignment).toBe(f.assignment);
    expect(result.warnings).toEqual([]);
    expect(f.assignmentRepository.create).toHaveBeenCalledWith({
      churchId,
      input: {
        eventTimeBlockId: EventTimeBlockId.from('block'),
        participationId,
        shiftId,
        volunteerId,
        shiftRequirementId,
        status: 'pending',
        assignedBy: actorId,
      },
      tx: f.tx,
    });
    expect(f.ministryParticipationRepository.updateState).toHaveBeenCalledWith({
      churchId,
      participationId,
      state: 'assigning',
      tx: f.tx,
    });
  });

  it('rejects overlapping active assignments', async () => {
    const f = createHarness();
    const overlap = new Assignment({
      id: AssignmentId.from('overlap'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId: ShiftId.from('other-shift'),
        volunteerId,
        roleId: RoleId.from('role'),
        shiftRequirementId,
        status: 'pending',
      },
    });
    f.assignmentRepository.listByVolunteerInRange.mockResolvedValue([overlap]);
    await expect(
      f.assignmentManager.createParticipationAssignment({
        churchId,
        shiftId,
        volunteerId,
        shiftRequirementId,
        actorId,
      }),
    ).rejects.toMatchObject({ reason: 'DUPLICATE_ASSIGNMENT' });
    expect(f.assignmentRepository.create).not.toHaveBeenCalled();
  });

  it('requires confirmation before publishing an incomplete participation and notifies its assigned volunteers', async () => {
    const f = createHarness();
    f.shiftRepository.listRequirementsByParticipation.mockResolvedValue([
      new ShiftRequirement({
        id: shiftRequirementId,
        props: {
          churchId,
          participationId,
          eventTimeBlockId: EventTimeBlockId.from('block'),
          shiftId,
          roleId: RoleId.from('role'),
          sectorId: SectorId.from('sector'),
          sectorName: 'Alpha',
          peopleNeeded: 2,
        },
      }),
    ]);
    const input = { churchId, cycleId, ministryId, userId: actorId };
    await expect(
      f.participationModules.schedulePublisher.publishCycle(input),
    ).resolves.toMatchObject({ published: false, belowFull: true });
    expect(
      f.ministryParticipationRepository.updateState,
    ).not.toHaveBeenCalled();
    f.assignmentRepository.listByParticipation.mockResolvedValue([
      f.assignment,
    ]);
    f.shiftRepository.listRequirementsByParticipation.mockResolvedValue([
      new ShiftRequirement({
        id: shiftRequirementId,
        props: {
          churchId,
          participationId,
          eventTimeBlockId: EventTimeBlockId.from('block'),
          shiftId,
          roleId: RoleId.from('role'),
          sectorId: SectorId.from('sector'),
          sectorName: 'Alpha',
          peopleNeeded: 2,
        },
      }),
    ]);
    await expect(
      f.participationModules.schedulePublisher.publishCycle({
        ...input,
        confirmBelowFull: true,
      }),
    ).resolves.toMatchObject({ published: true, belowFull: true });
    expect(f.ministryParticipationRepository.updateState).toHaveBeenCalledWith({
      churchId,
      participationId,
      state: 'published',
      tx: f.tx,
    });
    expect(f.notifications.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'schedule_published',
        to: [{ userId: UserId.from('user'), churchId }],
      }),
    );
  });

  it('shows only published participation assignments with visible statuses', async () => {
    const f = createHarness();
    const published = new MinistryParticipation({
      id: MinistryParticipationId.from('published'),
      props: {
        churchId,
        ministryId,
        eventId: EventId.from('event'),
        state: 'published',
      },
    });
    const visible = new Assignment({
      id: AssignmentId.from('visible'),
      props: {
        churchId,
        participationId: MinistryParticipationId.from('published'),
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        volunteerId,
        roleId: RoleId.from('role'),
        shiftRequirementId,
        status: 'pending',
      },
    });
    // The read itself leaves out drafts and unpublished participations.
    f.assignmentRepository.listPublishedByVolunteer.mockResolvedValue([
      { assignment: visible, cancelled: false },
    ]);
    f.ministryParticipationRepository.listByIds.mockResolvedValue([published]);
    f.volunteerRepository.listMemberMinistryIds.mockResolvedValue([]);
    f.ministryParticipationRepository.listByMinistries.mockResolvedValue([]);
    f.ministryRepository.listByChurch.mockResolvedValue([]);
    f.eventRepository.listByIds.mockResolvedValue([f.event]);
    f.eventRepository.getWithEventTimeBlocks.mockResolvedValue({
      event: f.event,
      eventTimeBlocks: [],
    });
    f.shiftRepository.listArrivalShifts.mockResolvedValue([
      {
        prepMinutes: 0,
        firstInBlock: true,
        shift: new Shift({
          id: shiftId,
          props: {
            churchId,
            participationId: MinistryParticipationId.from('published'),
            eventTimeBlockId: EventTimeBlockId.from('block'),
            startTime: start,
            endTime: end,
          },
        }),
      },
    ]);
    f.shiftRepository.listRequirementsByIds.mockResolvedValue([]);
    f.roleRepository.listByIds.mockResolvedValue([
      new Role({
        id: RoleId.from('role'),
        props: { churchId, ministryId, name: 'Greeter' },
      }),
    ]);
    const schedule = await f.volunteerManager.getPublishedSchedule({
      churchId,
      volunteerId,
    });
    expect(schedule.assignments.map((a) => a.assignmentId)).toEqual([
      'visible',
    ]);
  });

  it('ranks available volunteers by earlier service and marks unavailable volunteers last', async () => {
    const f = createHarness();
    const ada = new Volunteer({
      id: VolunteerId.from('ada'),
      props: {
        churchId,
        userId: UserId.from('ada-user'),
        name: 'Ada Lovelace',
      },
    });
    const grace = new Volunteer({
      id: VolunteerId.from('grace'),
      props: {
        churchId,
        userId: UserId.from('grace-user'),
        name: 'Grace Hopper',
      },
    });
    const alan = new Volunteer({
      id: VolunteerId.from('alan'),
      props: {
        churchId,
        userId: UserId.from('alan-user'),
        name: 'Alan Turing',
      },
    });
    const older = new Shift({
      id: ShiftId.from('older'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        startTime: parseInstant({ value: '2026-08-01T09:00:00Z' }),
        endTime: parseInstant({ value: '2026-08-01T10:00:00Z' }),
      },
    });
    const newer = new Shift({
      id: ShiftId.from('newer'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        startTime: parseInstant({ value: '2026-08-02T09:00:00Z' }),
        endTime: parseInstant({ value: '2026-08-02T10:00:00Z' }),
      },
    });
    const prior = (id: string, volunteer: string, priorShift: string) =>
      new Assignment({
        id,
        props: {
          churchId,
          participationId,
          eventTimeBlockId: EventTimeBlockId.from('block'),
          shiftId: priorShift,
          volunteerId: volunteer,
          roleId: RoleId.from('role'),
          shiftRequirementId,
          status: 'pending',
        },
      });
    f.volunteerRepository.listQualifiedForRoles.mockResolvedValue(
      new Map([[RoleId.from('role'), [grace, alan, ada]]]),
    );
    f.availabilityCheckRepository.listActiveMemberships.mockResolvedValue(
      [ada, grace, alan].map((person) => ({
        ministryMembershipId: person.id as string,
        volunteerId: person.id,
        userId: person.userId,
        volunteerName: person.name ?? '',
      })),
    );
    f.availabilityCheckRepository.listByCycle.mockResolvedValue(
      [ada, grace, alan].map(
        (person) =>
          new AvailabilityCheck({
            props: {
              churchId,
              cycleId,
              ministryMembershipId: person.id as string,
              state: 'confirmed',
            },
          }),
      ),
    );
    f.assignmentRepository.listByVolunteers.mockResolvedValue([
      prior('a', 'ada', 'older'),
      prior('g', 'grace', 'newer'),
    ]);
    f.shiftRepository.listConflictFacts.mockResolvedValue(
      [older, newer].map((shift) => ({
        shift,
        ministryName: 'Ministry',
        eventTitle: 'Prior service',
      })),
    );
    f.unavailableShiftRepository.listByVolunteers.mockResolvedValue([
      new UnavailableShift({
        props: {
          churchId,
          availabilityCheckId: AvailabilityCheckId.from('check'),
          shiftId,
          volunteerId: VolunteerId.from('alan'),
          shiftStartTime: start,
          shiftEndTime: end,
        },
      }),
    ]);
    const eligible =
      await f.participationModules.scheduleBuilderReader.listEligibleVolunteers(
        {
          churchId,
          shiftId,
        },
      );
    expect(
      eligible.map((item) => [
        item.volunteerName,
        item.answerState === 'available',
      ]),
    ).toEqual([
      ['Ada Lovelace', true],
      ['Grace Hopper', true],
      ['Alan Turing', false],
    ]);
  });

  it('maps same-role sector requirements to their own assignments and open places', async () => {
    const f = createHarness();
    const beta = new ShiftRequirement({
      id: ShiftRequirementId.from({ raw: 'beta' }),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        roleId: RoleId.from('role'),
        sectorId: SectorId.from('beta-sector'),
        sectorName: 'Beta',
        peopleNeeded: 1,
      },
    });
    const cancelledAlso = new Assignment({
      id: AssignmentId.from('cancelled'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        volunteerId,
        roleId: RoleId.from('role'),
        shiftRequirementId: ShiftRequirementId.from({ raw: 'beta' }),
        status: 'cancelled',
      },
    });
    f.volunteerRepository.listMemberMinistryIds.mockResolvedValue([ministryId]);
    f.ministryParticipationRepository.listByMinistry.mockResolvedValue([
      f.participation,
    ]);
    f.eventRepository.getById.mockResolvedValue(f.event);
    f.eventRepository.listWithEventTimeBlocks.mockResolvedValue([
      { event: f.event, eventTimeBlocks: [] },
    ]);
    f.shiftRepository.listByParticipations.mockResolvedValue([f.shift]);
    f.shiftRepository.listRequirementsByParticipations.mockResolvedValue([
      f.requirement,
      beta,
    ]);
    f.assignmentRepository.listByParticipations.mockResolvedValue([
      f.assignment,
      cancelledAlso,
    ]);
    f.roleRepository.listByMinistry.mockResolvedValue([
      new Role({
        id: RoleId.from('role'),
        props: { churchId, ministryId, name: 'Host' },
      }),
    ]);
    const schedule = await f.volunteerManager.getMinistrySchedule({
      churchId,
      ministryId,
      cycleId,
      volunteerId,
    });
    expect(schedule).toMatchObject({ cycleName: 'Cycle', published: true });
    // A cancelled place reads as Open; rows carry no confirmation state.
    expect(schedule.events[0]?.rows).toEqual([
      expect.objectContaining({
        roleName: 'Host',
        sectorName: 'Alpha',
        volunteerDisplayName: 'Alice Alpha',
        // The caller's own place, linked to its Assignment.
        isYou: true,
        assignmentId: f.assignment.id,
      }),
      expect.objectContaining({
        roleName: 'Host',
        sectorName: 'Beta',
        isYou: false,
      }),
    ]);
    expect(schedule.events[0]?.rows[1]).not.toHaveProperty('assignmentId');
    // Beta's place is still open on an upcoming Shift.
    expect(schedule.counts).toEqual({
      yourShifts: 1,
      events: 1,
      openPlaces: 1,
      people: 1,
    });
    expect(schedule.events[0]?.rows[0]).not.toHaveProperty('confirmationState');
    expect(schedule.events[0]?.rows[1]).not.toHaveProperty(
      'volunteerDisplayName',
    );
    // The repository keeps only the asked Cycle's participations.
    f.ministryParticipationRepository.listByMinistry.mockImplementation(
      async ({ cycleId: asked }) =>
        asked === cycleId ? [f.participation] : [],
    );
    const otherCycleId = CycleId.from('other-cycle');
    const otherCycle = await f.volunteerManager.getMinistrySchedule({
      churchId,
      ministryId,
      cycleId: otherCycleId,
      volunteerId,
    });
    expect(otherCycle).toMatchObject({ published: false, events: [] });
    expect(
      f.ministryParticipationRepository.listByMinistry,
    ).toHaveBeenCalledWith({
      churchId,
      ministryId,
      state: 'published',
      cycleId: otherCycleId,
    });
  });

  it('names a Shift only by its own label, leaving its time to the client', async () => {
    const f = createHarness();
    const unlabelled = new Shift({
      id: shiftId,
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        startTime: f.shift.startTime,
        endTime: f.shift.endTime,
      },
    });
    f.volunteerRepository.listMemberMinistryIds.mockResolvedValue([ministryId]);
    f.ministryParticipationRepository.listByMinistry.mockResolvedValue([
      f.participation,
    ]);
    f.eventRepository.listWithEventTimeBlocks.mockResolvedValue([
      { event: f.event, eventTimeBlocks: [] },
    ]);
    f.shiftRepository.listRequirementsByParticipations.mockResolvedValue([
      f.requirement,
    ]);
    f.assignmentRepository.listByParticipations.mockResolvedValue([]);
    f.roleRepository.listByMinistry.mockResolvedValue([]);
    const read = async () =>
      (
        await f.volunteerManager.getMinistrySchedule({
          churchId,
          ministryId,
          cycleId,
          volunteerId,
        })
      ).events[0]?.rows[0];

    f.shiftRepository.listByParticipations.mockResolvedValue([f.shift]);
    expect(await read()).toMatchObject({ shiftLabel: 'Morning' });
    // No UTC clock text: the client formats shiftStart/shiftEnd in the Church Timezone.
    f.shiftRepository.listByParticipations.mockResolvedValue([unlabelled]);
    expect(await read()).toMatchObject({
      shiftLabel: null,
      shiftStart: f.shift.startTime,
      shiftEnd: f.shift.endTime,
    });
  });

  it('counts open places only on upcoming Shifts', async () => {
    const f = createHarness();
    const threePlaces = new ShiftRequirement({
      id: shiftRequirementId,
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        roleId: RoleId.from('role'),
        sectorId: SectorId.from('sector'),
        sectorName: 'Alpha',
        peopleNeeded: 3,
      },
    });
    f.volunteerRepository.listMemberMinistryIds.mockResolvedValue([ministryId]);
    f.ministryParticipationRepository.listByMinistry.mockResolvedValue([
      f.participation,
    ]);
    f.eventRepository.listWithEventTimeBlocks.mockResolvedValue([
      { event: f.event, eventTimeBlocks: [] },
    ]);
    f.shiftRepository.listByParticipations.mockResolvedValue([f.shift]);
    f.shiftRepository.listRequirementsByParticipations.mockResolvedValue([
      threePlaces,
    ]);
    f.assignmentRepository.listByParticipations.mockResolvedValue([
      f.assignment,
    ]);
    f.roleRepository.listByMinistry.mockResolvedValue([]);
    const counts = async () =>
      (
        await f.volunteerManager.getMinistrySchedule({
          churchId,
          ministryId,
          cycleId,
          volunteerId,
        })
      ).counts;

    expect(await counts()).toEqual({
      yourShifts: 1,
      events: 1,
      openPlaces: 2,
      people: 1,
    });
    // Once the Shift starts nobody can fill it, so its places stop counting.
    setTestClock({ instant: parseInstant({ value: '2026-08-10T09:30:00Z' }) });
    expect(await counts()).toMatchObject({ openPlaces: 0, yourShifts: 1 });
  });

  it('narrows the full schedule by its filters, keeping counts and options whole', async () => {
    const f = createHarness();
    const beta = new ShiftRequirement({
      id: ShiftRequirementId.from({ raw: 'beta' }),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId,
        roleId: RoleId.from('role'),
        sectorId: SectorId.from('beta-sector'),
        sectorName: 'Beta',
        peopleNeeded: 1,
      },
    });
    f.volunteerRepository.listMemberMinistryIds.mockResolvedValue([ministryId]);
    f.ministryParticipationRepository.listByMinistry.mockResolvedValue([
      f.participation,
    ]);
    f.eventRepository.listWithEventTimeBlocks.mockResolvedValue([
      { event: f.event, eventTimeBlocks: [] },
    ]);
    f.shiftRepository.listByParticipations.mockResolvedValue([f.shift]);
    f.shiftRepository.listRequirementsByParticipations.mockResolvedValue([
      f.requirement,
      beta,
    ]);
    f.assignmentRepository.listByParticipations.mockResolvedValue([
      f.assignment,
    ]);
    f.roleRepository.listByMinistry.mockResolvedValue([]);
    const read = (filters: MinistryScheduleFilters) =>
      f.volunteerManager.getMinistrySchedule({
        churchId,
        ministryId,
        cycleId,
        volunteerId,
        filters,
      });
    const sectorsOf = (schedule: MinistrySchedule) =>
      schedule.events.flatMap(({ rows }) => rows.map((row) => row.sectorName));

    const all = await read({});
    expect(sectorsOf(all)).toEqual(['Alpha', 'Beta']);
    expect(all.options.sectors.map(({ name }) => name)).toEqual([
      'Alpha',
      'Beta',
    ]);
    expect(all.options.dates).toEqual([
      expect.objectContaining({ eventId: f.event.id }),
    ]);

    const beta1 = await read({ sectorId: 'beta-sector' });
    expect(sectorsOf(beta1)).toEqual(['Beta']);
    // Counts and options describe the whole schedule, whatever the filters.
    expect(beta1.counts).toEqual(all.counts);
    expect(beta1.options).toEqual(all.options);

    // Alice A. serves here: "alice" and an accented "ÁLICE" both find her.
    expect((await read({ search: 'ÁLICE' })).events).toHaveLength(1);
    expect((await read({ search: 'nobody' })).events).toEqual([]);
    expect((await read({ mine: true })).events).toHaveLength(1);
    expect((await read({ eventId: 'another-event' })).events).toEqual([]);
  });

  it('warns when an assignment is requested for an unavailable volunteer', async () => {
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
    const result = await f.assignmentManager.createParticipationAssignment({
      churchId,
      shiftId,
      volunteerId,
      shiftRequirementId,
      actorId,
    });
    expect(result.warnings).toEqual([
      expect.objectContaining({ type: 'UNAVAILABLE' }),
    ]);
  });

  it('refuses a duplicate on the same shift and a requirement from another shift', async () => {
    const f = createHarness();
    f.assignmentRepository.listByShift.mockResolvedValue([f.assignment]);
    const input = {
      churchId,
      shiftId,
      volunteerId,
      shiftRequirementId,
      actorId,
    };
    await expect(
      f.assignmentManager.createParticipationAssignment(input),
    ).rejects.toMatchObject({ reason: 'DUPLICATE_ASSIGNMENT' });
    expect(f.assignmentRepository.create).not.toHaveBeenCalled();
    f.shiftRepository.getRequirementForShift.mockRejectedValue(
      new Error('Shift requirement not found'),
    );
    await expect(
      f.assignmentManager.createParticipationAssignment(input),
    ).rejects.toThrow('Shift requirement not found');
  });

  it('breaks equal eligibility ties by name and flags overlapping service', async () => {
    const f = createHarness();
    const zoe = new Volunteer({
      id: VolunteerId.from('zoe'),
      props: { churchId, userId: UserId.from('zoe-user'), name: 'Zoe' },
    });
    const amy = new Volunteer({
      id: VolunteerId.from('amy'),
      props: { churchId, userId: UserId.from('amy-user'), name: 'Amy' },
    });
    f.volunteerRepository.listQualifiedForRoles.mockResolvedValue(
      new Map([[RoleId.from('role'), [zoe, amy]]]),
    );
    const eligible =
      await f.participationModules.scheduleBuilderReader.listEligibleVolunteers(
        {
          churchId,
          shiftId,
        },
      );
    expect(eligible.map((item) => item.volunteerName)).toEqual(['Amy', 'Zoe']);
    const overlapShift = new Shift({
      id: ShiftId.from('overlap'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        startTime: start,
        endTime: end,
      },
    });
    const overlap = new Assignment({
      id: AssignmentId.from('overlap-assignment'),
      props: {
        churchId,
        participationId,
        eventTimeBlockId: EventTimeBlockId.from('block'),
        shiftId: ShiftId.from('overlap'),
        volunteerId: VolunteerId.from('amy'),
        roleId: RoleId.from('role'),
        shiftRequirementId,
        status: 'pending',
      },
    });
    f.assignmentRepository.listByVolunteers.mockResolvedValue([overlap]);
    f.shiftRepository.listConflictFacts.mockResolvedValue([
      {
        shift: overlapShift,
        ministryName: 'Ministry',
        eventTitle: 'Other service',
      },
    ]);
    const conflicted =
      await f.participationModules.scheduleBuilderReader.listEligibleVolunteers(
        {
          churchId,
          shiftId,
        },
      );
    expect(
      conflicted.find((item) => item.volunteerName === 'Amy'),
    ).toMatchObject({
      conflict: expect.objectContaining({ assignmentId: expect.any(String) }),
    });
  });
});
