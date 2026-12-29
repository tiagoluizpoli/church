import { appConfig } from '@church/app-config';
import { parseCalendarDay, parseInstant, setTestClock } from '@lunalabs/time';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { Church } from '@/modules/core/domain/entities/church';
import { Cycle } from '@/modules/core/domain/entities/cycle';
import { Event } from '@/modules/core/domain/entities/event';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { Ministry } from '@/modules/core/domain/entities/ministry';
import { Notification } from '@/modules/core/domain/entities/notification';
import { Role } from '@/modules/core/domain/entities/role';
import { IsolationBreachError } from '@/modules/core/domain/errors/isolation-breach-error';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { AvailabilityCheckId } from '@/modules/scheduling/domain/branded-ids/availability-check-id';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { ShiftRequirementId } from '@/modules/scheduling/domain/branded-ids/shift-requirement-id';
import type {
  CheckContext,
  CheckShiftRow,
} from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';
import { Assignment } from '@/modules/scheduling/domain/entities/assignment';
import { AvailabilityCheck } from '@/modules/scheduling/domain/entities/availability-check';
import { MinistryParticipation } from '@/modules/scheduling/domain/entities/ministry-participation';
import { Shift } from '@/modules/scheduling/domain/entities/shift';
import { ShiftRequirement } from '@/modules/scheduling/domain/entities/shift-requirement';
import { UnavailableShift } from '@/modules/scheduling/domain/entities/unavailable-shift';
import { passThroughInboxPage } from '@/tests/test-support/inbox-page-rewording';
import {
  createAssignmentRepositoryFake,
  createAuthorityManagerFake,
  createAvailabilityCheckRepositoryFake,
  createChurchRepositoryFake,
  createCycleRepositoryFake,
  createEventRepositoryFake,
  createMinistryParticipationRepositoryFake,
  createMinistryRepositoryFake,
  createNotificationRepositoryFake,
  createRoleRepositoryFake,
  createShiftRepositoryFake,
  createSwapRequestRepositoryFake,
  createTransactionContextFake,
  createUnavailableShiftRepositoryFake,
  createUnitOfWorkFake,
  createVolunteerRepositoryFake,
} from '@/tests/test-support/repository-contract-fakes';
import { buildVolunteerManagers } from '@/tests/test-support/volunteer-managers';

const churchId = ChurchId.from('church');
const volunteerId = VolunteerId.from('volunteer');
const checkId = AvailabilityCheckId.from('check');
const cycleId = CycleId.from('cycle');
const ministryId = MinistryId.from('ministry');
const eventId = EventId.from('event');
const morning = ShiftId.from('morning');
const evening = ShiftId.from('evening');
const instant = (value: string) => parseInstant({ value });
const shifts: [CheckShiftRow, CheckShiftRow] = [
  {
    published: false,
    openSpot: false,
    assigned: false,
    shiftId: morning,
    eventId,
    eventTitle: 'Service',
    startTime: instant('2026-08-02T12:00:00Z'),
    endTime: instant('2026-08-02T15:00:00Z'),
  },
  {
    published: false,
    openSpot: false,
    assigned: false,
    shiftId: evening,
    eventId,
    eventTitle: 'Service',
    startTime: instant('2026-08-02T18:00:00Z'),
    endTime: instant('2026-08-02T22:00:00Z'),
  },
];
const input = { churchId, volunteerId, checkId };
function createHarness() {
  const tx = createTransactionContextFake();
  const check = new AvailabilityCheck({
    id: checkId,
    props: { churchId, cycleId, ministryMembershipId: 'membership' },
  });
  const context: CheckContext = {
    answerBy: null,
    readOnly: false,
    check,
    volunteerId,
    ministryId,
    ministryName: 'Music',
    cycleName: 'August',
    timeZone: 'America/Sao_Paulo',
  };
  const volunteerRepo = createVolunteerRepositoryFake();
  volunteerRepo.listMemberMinistryIds.mockResolvedValue([]);
  const assignmentRepo = createAssignmentRepositoryFake();
  const unavailableShiftRepo = createUnavailableShiftRepositoryFake();
  unavailableShiftRepo.listUnavailableShiftsByCheck.mockResolvedValue([]);
  const notificationRepo = createNotificationRepositoryFake();
  notificationRepo.list.mockResolvedValue({ items: [] });
  notificationRepo.countUnread.mockResolvedValue(0);
  const cycleRepo = createCycleRepositoryFake();
  const eventRepo = createEventRepositoryFake();
  const shiftRepo = createShiftRepositoryFake();
  const ministryRepo = createMinistryRepositoryFake();
  ministryRepo.listByChurch.mockResolvedValue([]);
  const participationRepo = createMinistryParticipationRepositoryFake();
  participationRepo.listByIds.mockResolvedValue([]);
  const roleRepo = createRoleRepositoryFake();
  const availabilityCheckRepo = createAvailabilityCheckRepositoryFake();
  availabilityCheckRepo.getCheckContext.mockResolvedValue(context);
  availabilityCheckRepo.listByVolunteer.mockResolvedValue([context]);
  availabilityCheckRepo.listCheckShifts.mockResolvedValue(shifts);
  // The list reads in batches: answer from the single-check fakes each test sets.
  availabilityCheckRepo.listCheckShiftsByChecks.mockImplementation(async () => {
    const rows = await availabilityCheckRepo.listCheckShifts({
      churchId,
      checkId,
    });
    return rows.map((row) => ({ ...row, availabilityCheckId: checkId }));
  });
  unavailableShiftRepo.listUnavailableShiftsByChecks.mockImplementation(() =>
    unavailableShiftRepo.listUnavailableShiftsByCheck({
      churchId,
      availabilityCheckId: checkId,
    }),
  );
  const unitOfWork = createUnitOfWorkFake({ tx });
  const churchRepo = createChurchRepositoryFake();
  churchRepo.getById.mockResolvedValue(
    new Church({
      props: {
        name: 'Church',
        slug: 'church',
        timezone: 'America/Sao_Paulo',
      },
    }),
  );
  const { volunteerHomeManager: homeManager, volunteerManager: manager } =
    buildVolunteerManagers({
      swapRequestRepo: createSwapRequestRepositoryFake(),
      volunteerRepo,
      assignmentRepo,
      unavailableShiftRepo,
      notificationRepo,
      notificationKinds: passThroughInboxPage,
      cycleRepo,
      eventRepo,
      shiftRepo,
      ministryRepo,
      participationRepo,
      roleRepo,
      availabilityCheckRepo,
      churchRepo,
      authorityManager: createAuthorityManagerFake(),
      unitOfWork,
      config: appConfig,
    });
  return {
    manager,
    homeManager,
    tx,
    context,
    volunteerRepo,
    assignmentRepo,
    unavailableShiftRepo,
    notificationRepo,
    notificationKinds: passThroughInboxPage,
    eventRepo,
    shiftRepo,
    ministryRepo,
    participationRepo,
    roleRepo,
    availabilityCheckRepo,
    cycleRepo,
  };
}

function markOf(shiftId: ShiftId) {
  const shift = shifts.find((row) => row.shiftId === shiftId) ?? shifts[0];
  return new UnavailableShift({
    props: {
      churchId,
      availabilityCheckId: checkId,
      shiftId,
      volunteerId,
      shiftStartTime: shift.startTime,
      shiftEndTime: shift.endTime,
    },
  });
}

describe('volunteer availability', () => {
  beforeEach(() => {
    // Before both Shifts end, so they stay answerable.
    setTestClock({ instant: instant('2026-08-01T12:00:00Z') });
  });
  it('lists and resolves shifts as available by default', async () => {
    const { manager } = createHarness();
    expect(
      await manager.listAvailabilityChecks({ churchId, volunteerId }),
    ).toEqual([
      expect.objectContaining({
        id: checkId,
        state: 'pending',
        totalShiftCount: 2,
        unavailableShiftCount: 0,
        openShiftCount: 2,
      }),
    ]);
    const detail = await manager.getAvailabilityCheck(input);
    expect(
      detail.days.flatMap((day) => day.shifts.map((shift) => shift.available)),
    ).toEqual([true, true]);
  });
  it('locks an ended Shift out of the list summary, the day counts and new answers', async () => {
    const { manager, unavailableShiftRepo } = createHarness();
    // The morning Shift has ended; the evening one is still ahead.
    setTestClock({ instant: instant('2026-08-02T16:00:00Z') });
    unavailableShiftRepo.listUnavailableShiftsByCheck.mockResolvedValue([
      markOf(morning),
    ]);
    expect(
      await manager.listAvailabilityChecks({ churchId, volunteerId }),
    ).toEqual([
      expect.objectContaining({
        totalShiftCount: 1,
        unavailableShiftCount: 0,
        openShiftCount: 1,
      }),
    ]);
    const detail = await manager.getAvailabilityCheck(input);
    expect(detail.days).toEqual([
      {
        date: parseCalendarDay({ value: '2026-08-02' }),
        state: 'open',
        shifts: [
          expect.objectContaining({
            shiftId: morning,
            available: false,
            answerable: false,
          }),
          expect.objectContaining({
            shiftId: evening,
            available: true,
            answerable: true,
          }),
        ],
      },
    ]);
    expect(detail.counts).toEqual({
      openDays: 1,
      pastDays: 0,
      publishedDays: 0,
      openShifts: 1,
    });
  });
  it('keeps the mark on an ended Shift when the answer leaves it out', async () => {
    const { manager, unavailableShiftRepo, tx } = createHarness();
    setTestClock({ instant: instant('2026-08-02T16:00:00Z') });
    unavailableShiftRepo.listUnavailableShiftsByCheck.mockResolvedValue([
      markOf(morning),
    ]);
    await manager.answerAvailabilityCheck({ ...input, shiftIds: [] });
    expect(
      unavailableShiftRepo.replaceUnavailableShiftsForCheck,
    ).toHaveBeenCalledWith({
      churchId,
      availabilityCheckId: checkId,
      shiftIds: [morning],
      tx,
    });
  });
  it('ignores a new answer for an ended Shift, explicit or whole-day, without refusing it', async () => {
    const { manager, unavailableShiftRepo, tx } = createHarness();
    setTestClock({ instant: instant('2026-08-02T16:00:00Z') });
    await manager.answerAvailabilityCheck({
      ...input,
      shiftIds: [morning],
      wholeDayDates: ['2026-08-02'],
    });
    expect(
      unavailableShiftRepo.replaceUnavailableShiftsForCheck,
    ).toHaveBeenCalledWith({
      churchId,
      availabilityCheckId: checkId,
      shiftIds: [evening],
      tx,
    });
  });
  it('counts only the Shifts still open to answer in the list summary', async () => {
    const { manager, availabilityCheckRepo, unavailableShiftRepo } =
      createHarness();
    availabilityCheckRepo.listCheckShifts.mockResolvedValue([
      { ...shifts[0], published: true },
      shifts[1],
    ]);
    unavailableShiftRepo.listUnavailableShiftsByCheck.mockResolvedValue(
      shifts.map((shift) => markOf(shift.shiftId)),
    );
    expect(
      await manager.listAvailabilityChecks({ churchId, volunteerId }),
    ).toEqual([
      expect.objectContaining({
        totalShiftCount: 1,
        unavailableShiftCount: 1,
      }),
    ]);
  });
  it('reports the whole answer in the list summary once no Shift is left to answer', async () => {
    const { manager, unavailableShiftRepo } = createHarness();
    // Both Shifts have ended: the summary must still show the unavailable one.
    setTestClock({ instant: instant('2026-08-03T12:00:00Z') });
    unavailableShiftRepo.listUnavailableShiftsByCheck.mockResolvedValue([
      markOf(morning),
    ]);
    expect(
      await manager.listAvailabilityChecks({ churchId, volunteerId }),
    ).toEqual([
      expect.objectContaining({
        totalShiftCount: 2,
        unavailableShiftCount: 1,
      }),
    ]);
  });
  it('denies a ministry schedule to a non-member', async () => {
    const { manager } = createHarness();
    await expect(
      manager.getMinistrySchedule({
        churchId,
        volunteerId,
        ministryId,
        cycleId,
      }),
    ).rejects.toBeInstanceOf(IsolationBreachError);
  });
});

describe('volunteer dashboard', () => {
  it('composes published assignments, notification preview and ministry options', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T00:00:00Z'));
    try {
      const f = createHarness();
      const userId = UserId.from('user');
      const event = new Event({
        id: eventId,
        props: {
          churchId,
          cycleId,
          title: 'Service',
          start: shifts[0].startTime,
          end: shifts[1].endTime,
        },
      });
      const block = new EventTimeBlock({
        id: EventTimeBlockId.from('block'),
        props: {
          churchId,
          eventId,
          startTime: shifts[0].startTime,
          endTime: shifts[0].endTime,
        },
      });
      const participation = new MinistryParticipation({
        id: MinistryParticipationId.from('participation'),
        props: { churchId, ministryId, eventId, state: 'published' },
      });
      const shift = new Shift({
        id: morning,
        props: {
          churchId,
          participationId: participation.id,
          eventTimeBlockId: block.id,
          startTime: shifts[0].startTime,
          endTime: shifts[0].endTime,
        },
      });
      const assignment = new Assignment({
        id: AssignmentId.from('assignment'),
        props: {
          churchId,
          volunteerId,
          eventTimeBlockId: block.id,
          participationId: participation.id,
          shiftId: shift.id,
          roleId: RoleId.from('role'),
          shiftRequirementId: ShiftRequirementId.from({ raw: 'requirement' }),
          status: 'pending',
        },
      });
      const notification = new Notification({
        props: {
          scopeId: churchId,
          recipientId: userId,
          sourceOutboxId: 'outbox',
          kind: 'ministry_invitation',
          data: {
            ministryInvitationId: MinistryInvitationId.from('invitation'),
            ministryId,
            ministryName: 'Music',
            churchName: 'Igreja Graça',
            churchLogoUrl: null,
            churchAccent: null,
            churchTimezone: 'America/Sao_Paulo',
            inviterName: 'Lídia',
            ministryAccessLevel: 'volunteer',
            roleNames: ['Recepção'],
            expiresAt: parseInstant({ value: '2026-12-20T13:00:00.000Z' }),
          },
        },
      });
      f.volunteerRepo.listMemberMinistryIds.mockResolvedValue([ministryId]);
      f.ministryRepo.listByChurch.mockResolvedValue([
        new Ministry({ id: ministryId, props: { churchId, name: 'Music' } }),
      ]);
      f.eventRepo.getWithEventTimeBlocks.mockResolvedValue({
        event,
        eventTimeBlocks: [block],
      });
      f.eventRepo.getById.mockResolvedValue(event);
      f.eventRepo.getWithEventTimeBlocks.mockResolvedValue({
        event: event,
        eventTimeBlocks: [],
      });
      f.unavailableShiftRepo.listByVolunteerForEvent.mockResolvedValue([]);
      f.assignmentRepo.listPublishedByVolunteer.mockResolvedValue([
        { assignment, cancelled: false },
      ]);
      f.participationRepo.listByIds.mockResolvedValue([participation]);
      f.eventRepo.listByIds.mockResolvedValue([event]);
      f.shiftRepo.listArrivalShifts.mockResolvedValue([
        { shift, prepMinutes: 0, firstInBlock: true },
      ]);
      // Every Assignment's requirement exists (non-null FK), with its Sector.
      f.shiftRepo.listRequirementsByIds.mockResolvedValue([
        new ShiftRequirement({
          id: ShiftRequirementId.from({ raw: 'requirement' }),
          props: {
            churchId,
            eventTimeBlockId: block.id,
            participationId: participation.id,
            shiftId: shift.id,
            roleId: RoleId.from('role'),
            sectorId: SectorId.from('sector'),
            sectorName: 'Main Door',
            peopleNeeded: 1,
          },
        }),
      ]);
      f.roleRepo.listByIds.mockResolvedValue([
        new Role({
          id: RoleId.from('role'),
          props: { churchId, ministryId, name: 'Singer' },
        }),
      ]);
      f.notificationRepo.countUnread.mockResolvedValue(2);
      f.notificationRepo.list.mockResolvedValue({ items: [notification] });
      const dashboard = await f.homeManager.getDashboard({
        modulesOn: ['scheduling'],
        churchId,
        volunteerId,
        userId,
      });
      expect(dashboard.upcomingAssignments).toEqual([
        expect.objectContaining({
          eventId,
          ministryId,
          assignmentId: AssignmentId.from('assignment'),
          status: 'pending',
        }),
      ]);
      expect(dashboard.unreadNotificationCount).toBe(2);
      expect(dashboard.notificationPreview).toEqual([notification]);
      expect(f.notificationRepo.list).toHaveBeenCalledWith({
        scopeId: churchId,
        recipientId: userId,
        limit: 3,
      });
      expect(dashboard.defaultMinistryId).toBe(ministryId);
      expect(dashboard.ministryOptions).toEqual([
        { id: ministryId, name: 'Music' },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
  it('lists in-progress and later assignments with names, and the published schedules of its ministries', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T12:00:00Z'));
    try {
      const f = createHarness();
      const event = new Event({
        id: eventId,
        props: {
          churchId,
          cycleId,
          title: 'Service',
          start: instant('2026-08-01T10:00:00Z'),
          end: instant('2026-10-01T00:00:00Z'),
        },
      });
      const participation = new MinistryParticipation({
        id: MinistryParticipationId.from('participation'),
        props: { churchId, ministryId, eventId, state: 'published' },
      });
      const requirementId = ShiftRequirementId.from({ raw: 'requirement' });
      const makeAssignment = (id: string) =>
        new Assignment({
          id,
          props: {
            churchId,
            volunteerId,
            eventTimeBlockId: EventTimeBlockId.from('block'),
            participationId: participation.id,
            shiftId: id,
            roleId: RoleId.from('role'),
            shiftRequirementId: requirementId,
            status: 'pending',
          },
        });
      const bounds: Record<string, [string, string]> = {
        ended: ['2026-08-01T08:00:00Z', '2026-08-01T10:00:00Z'],
        running: ['2026-08-01T11:00:00Z', '2026-08-01T13:00:00Z'],
        far: ['2026-09-15T00:00:00Z', '2026-09-15T01:00:00Z'],
      };
      f.volunteerRepo.listMemberMinistryIds.mockResolvedValue([ministryId]);
      f.ministryRepo.listByChurch.mockResolvedValue([
        new Ministry({ id: ministryId, props: { churchId, name: 'Music' } }),
      ]);
      f.participationRepo.listByMinistries.mockResolvedValue([participation]);
      f.assignmentRepo.listPublishedByVolunteer.mockResolvedValue(
        ['ended', 'running', 'far']
          .map(makeAssignment)
          .map((assignment) => ({ assignment, cancelled: false })),
      );
      f.participationRepo.listByIds.mockResolvedValue([participation]);
      f.eventRepo.listByIds.mockResolvedValue([event]);
      f.eventRepo.getWithEventTimeBlocks.mockResolvedValue({
        event: event,
        eventTimeBlocks: [],
      });
      f.cycleRepo.listByIds.mockResolvedValue([
        new Cycle({
          id: cycleId,
          props: {
            churchId,
            name: 'August',
            startDate: parseCalendarDay({ value: '2026-08-01' }),
            endDate: parseCalendarDay({ value: '2026-08-31' }),
            state: 'open',
          },
        }),
      ]);
      f.shiftRepo.listArrivalShifts.mockImplementation(async ({ shiftIds }) =>
        shiftIds.map((shiftId) => ({
          prepMinutes: 0,
          firstInBlock: true,
          shift: new Shift({
            id: shiftId,
            props: {
              churchId,
              participationId: participation.id,
              eventTimeBlockId: EventTimeBlockId.from('block'),
              startTime: instant(bounds[shiftId as string]?.[0] as string),
              endTime: instant(bounds[shiftId as string]?.[1] as string),
            },
          }),
        })),
      );
      f.shiftRepo.listRequirementsByIds.mockResolvedValue([
        new ShiftRequirement({
          id: requirementId,
          props: {
            churchId,
            eventTimeBlockId: EventTimeBlockId.from('block'),
            participationId: participation.id,
            shiftId: ShiftId.from('running'),
            roleId: RoleId.from('role'),
            sectorId: SectorId.from('sector'),
            sectorName: 'Main Door',
            peopleNeeded: 1,
          },
        }),
      ]);
      f.roleRepo.listByIds.mockResolvedValue([
        new Role({
          id: RoleId.from('role'),
          props: { churchId, ministryId, name: 'Greeter' },
        }),
      ]);

      const schedule = await f.manager.getPublishedSchedule({
        churchId,
        volunteerId,
      });

      expect(schedule.assignments).toEqual([
        expect.objectContaining({
          assignmentId: 'running',
          eventTitle: 'Service',
          ministryName: 'Music',
          sectorName: 'Main Door',
          roleName: 'Greeter',
          startTime: instant('2026-08-01T11:00:00Z'),
          endTime: instant('2026-08-01T13:00:00Z'),
        }),
        expect.objectContaining({ assignmentId: 'far' }),
      ]);
      expect(schedule.schedules).toEqual([
        { ministryId, ministryName: 'Music', cycleId, cycleName: 'August' },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
