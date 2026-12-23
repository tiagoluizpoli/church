import {
  fromDate,
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { describe, expect, it, vi } from 'vitest';
import { DbCycleManager } from '@/modules/core/application/db-cycle-manager';
import { DbPlanningEventManager } from '@/modules/core/application/db-planning-event-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { TemplateTimeBlockId } from '@/modules/core/domain/branded-ids/template-time-block-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { Church } from '@/modules/core/domain/entities/church';
import { Cycle, type CycleState } from '@/modules/core/domain/entities/cycle';
import { Event, type EventStatus } from '@/modules/core/domain/entities/event';
import { EventTemplate } from '@/modules/core/domain/entities/event-template';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { TemplateTimeBlock } from '@/modules/core/domain/entities/template-time-block';
import { EventOutsideCycleError } from '@/modules/core/domain/errors/event-outside-cycle';
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import { LastRemainingEventTimeBlockError } from '@/modules/core/domain/errors/last-remaining-event-time-block-error';
import { OverlappingCycleError } from '@/modules/core/domain/errors/overlapping-cycle';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import { SchedulingCalendarChange } from '@/modules/scheduling/application/scheduling-calendar-change';
import { UsualSetupStaffingSeeder } from '@/modules/scheduling/application/usual-setup-staffing-seeder';
import { DraftStaffingReconciliationRequiredError } from '@/modules/scheduling/domain/errors/draft-staffing-reconciliation-required';
import { ProfileSeeder } from '@/modules/scheduling/domain/services/church-identity/profile-seeder';
import {
  createActuallyServesRepositoryFake,
  createAssignmentRepositoryFake,
  createChurchRepositoryFake,
  createCycleRepositoryFake,
  createEventTemplateRepositoryFake,
  createEventTimeBlockRepositoryFake,
  createMinistryParticipationRepositoryFake,
  createMinistryRepositoryFake,
  createMinistrySchedulingSettingsRepositoryFake,
  createPlanningEventRepositoryFake,
  createShiftRepositoryFake,
  createTransactionContextFake,
  createUnavailableShiftRepositoryFake,
  createUnitOfWorkFake,
  createUsualSetupRepositoryFake,
  createVolunteerRepositoryFake,
} from '@/tests/test-support/repository-contract-fakes';

const churchId = ChurchId.from('church-1');
const actingUserId = UserId.from('user-1');
const cycleId = CycleId.from('cycle-1');
const eventId = EventId.from('event-1');
const eventTimeBlockId = EventTimeBlockId.from('block-1');
const startDate = new Date('2099-01-01T00:00:00Z');
const endDate = new Date('2099-01-31T00:00:00Z');
const start = new Date('2099-01-02T09:00:00Z');
const end = new Date('2099-01-02T10:00:00Z');
const instant = (date: Date) => fromDate({ date });
const tx = createTransactionContextFake();

/** The staffing seeder and repositories both planning managers share. */
function createPlanningDependencies() {
  const cycleRepository = createCycleRepositoryFake();
  const eventRepository = createPlanningEventRepositoryFake();
  const churchRepository = createChurchRepositoryFake();
  churchRepository.getById.mockResolvedValue(
    new Church({
      id: churchId,
      props: { name: 'Church', slug: 'church', timezone: 'UTC' },
    }),
  );
  const participationRepository = createMinistryParticipationRepositoryFake();
  participationRepository.seedParticipations.mockResolvedValue([]);
  const shiftRepository = createShiftRepositoryFake();
  const usualSetupRepository = createUsualSetupRepositoryFake();
  const ministryRepository = createMinistryRepositoryFake();
  const unitOfWork = createUnitOfWorkFake({ tx });
  const ministrySchedulingSettingsRepository =
    createMinistrySchedulingSettingsRepositoryFake();
  const staffingSeeder = new UsualSetupStaffingSeeder({
    profileSeeder: new ProfileSeeder(),
    participationRepository,
    actuallyServesRepository: createActuallyServesRepositoryFake(),
    shiftRepository,
    usualSetupRepository,
    ministryRepository,
    ministrySchedulingSettingsRepository,
  });
  const volunteerRepository = createVolunteerRepositoryFake();
  volunteerRepository.listActiveMinistryLeaderships.mockResolvedValue([]);
  const notifications = { enqueue: vi.fn(async () => undefined) };
  return {
    cycleRepository,
    eventRepository,
    churchRepository,
    participationRepository,
    shiftRepository,
    usualSetupRepository,
    ministryRepository,
    ministrySchedulingSettingsRepository,
    unitOfWork,
    staffingSeeder,
    volunteerRepository,
    notifications,
    servedModules: [],
    actuallyServesRepository: createActuallyServesRepositoryFake(),
    calendarChanges: [
      new SchedulingCalendarChange({
        participationRepository,
        ministrySchedulingSettingsRepository,
        staffingSeeder,
        volunteerRepository,
        notifications,
        shiftRepository,
        churchRepository,
        recipients: {
          ministryLeadersOrAdmins: vi.fn(),
          eventChangedRecipients: vi.fn().mockResolvedValue([]),
        },
        assignmentRepository: createAssignmentRepositoryFake(),
        unavailableShiftRepository: createUnavailableShiftRepositoryFake(),
        assignmentLifecycle: {} as never,
        // Scheduling on and unlocked, as these Churches are.
        churchModuleRepository: {
          list: vi.fn().mockResolvedValue([
            {
              module: 'scheduling',
              isOn: true,
              turningOff: null,
              lockedSince: null,
              lockWaiting: null,
            },
          ]),
        } as never,
      }),
    ],
  };
}

function createCycleHarness() {
  const cycle = new Cycle({
    id: cycleId,
    props: {
      churchId,
      name: 'January',
      startDate: parseCalendarDay({ value: '2099-01-01' }),
      endDate: parseCalendarDay({ value: '2099-01-31' }),
    },
  });
  const dependencies = createPlanningDependencies();
  dependencies.cycleRepository.create.mockResolvedValue(cycle);
  dependencies.cycleRepository.findOverlapping.mockResolvedValue([]);
  dependencies.cycleRepository.acquireChurchLock.mockResolvedValue(undefined);
  const manager = new DbCycleManager(dependencies);
  return { manager, cycle, ...dependencies };
}

interface MakeEventInput {
  status?: EventStatus;
  owner?: CycleId;
}
function makeEvent({ status = 'draft', owner = cycleId }: MakeEventInput = {}) {
  return new Event({
    id: eventId,
    props: {
      churchId,
      cycleId: owner,
      title: 'Service',
      start: instant(start),
      end: instant(end),
      status,
    },
  });
}
interface MakeCycleInput {
  state?: CycleState;
}
function makeCycle({ state = 'draft' }: MakeCycleInput = {}) {
  return new Cycle({
    id: cycleId,
    props: {
      churchId,
      name: 'January',
      startDate: parseCalendarDay({ value: '2099-01-01' }),
      endDate: parseCalendarDay({ value: '2099-01-31' }),
      state,
    },
  });
}
interface MakeBlockInput {
  owner?: EventId;
}
function makeBlock({ owner = eventId }: MakeBlockInput = {}) {
  return new EventTimeBlock({
    id: eventTimeBlockId,
    props: {
      churchId,
      eventId: owner,
      startTime: instant(start),
      endTime: instant(end),
      label: 'Worship',
    },
  });
}

function createPlanningEventHarness() {
  const dependencies = createPlanningDependencies();
  const { cycleRepository, eventRepository } = dependencies;
  cycleRepository.getById.mockResolvedValue(makeCycle());
  eventRepository.createEvent.mockResolvedValue(makeEvent());
  eventRepository.updateEvent.mockResolvedValue(makeEvent());
  eventRepository.getEvent.mockResolvedValue(makeEvent());
  eventRepository.listCycleEvents.mockResolvedValue([]);
  const templateRepository = createEventTemplateRepositoryFake();
  templateRepository.getByIds.mockResolvedValue([]);
  const eventTimeBlockRepository = createEventTimeBlockRepositoryFake();
  eventTimeBlockRepository.getById.mockResolvedValue(makeBlock());
  eventTimeBlockRepository.listByEvent.mockResolvedValue([]);
  eventTimeBlockRepository.create.mockResolvedValue(makeBlock());
  eventTimeBlockRepository.update.mockResolvedValue(makeBlock());
  const manager = new DbPlanningEventManager({
    cycleEventGenerator: new CycleEventGenerator(),
    ...dependencies,
    templateRepository,
    precedenceRepository: {
      listByTemplate: vi.fn().mockResolvedValue([]),
    } as never,
    eventTimeBlockRepository,
    // Move confirmation is covered by the HTTP suite on real PostgreSQL.
  });
  return {
    manager,
    templateRepository,
    eventTimeBlockRepository,
    ...dependencies,
  };
}

describe('DbCycleManager', () => {
  it('reads the anchors for the Church-timezone today, not the UTC one', async () => {
    const harness = createCycleHarness();
    harness.churchRepository.getById.mockResolvedValue(
      new Church({
        id: churchId,
        props: {
          name: 'Church',
          slug: 'church',
          timezone: 'America/Sao_Paulo',
        },
      }),
    );
    harness.cycleRepository.findAnchors.mockResolvedValue({
      current: harness.cycle,
      next: null,
    });
    // 23:00 on the 10th in São Paulo, already the 11th in UTC.
    setTestClock({
      instant: parseInstant({ value: '2026-11-11T02:00:00.000Z' }),
    });
    try {
      await expect(
        harness.manager.getCycleAnchors({ churchId }),
      ).resolves.toEqual({ current: harness.cycle, next: null });
    } finally {
      resetClock();
    }
    expect(harness.cycleRepository.findAnchors).toHaveBeenCalledWith({
      churchId,
      today: parseCalendarDay({ value: '2026-11-10' }),
    });
  });

  it('creates a non-overlapping cycle while holding the church lock in the transaction', async () => {
    const { manager, cycle, cycleRepository } = createCycleHarness();
    const input = { churchId, name: 'January', startDate, endDate };
    expect(await manager.createCycle(input)).toBe(cycle);
    expect(cycleRepository.acquireChurchLock).toHaveBeenCalledWith({
      churchId,
      tx,
    });
    expect(cycleRepository.findOverlapping).toHaveBeenCalledWith({
      churchId,
      startDate,
      endDate,
      tx,
    });
    expect(cycleRepository.create).toHaveBeenCalledWith({ ...input, tx });
  });

  it('rejects an overlapping cycle without creating it', async () => {
    const { manager, cycle, cycleRepository } = createCycleHarness();
    vi.mocked(cycleRepository.findOverlapping).mockResolvedValue([cycle]);
    await expect(
      manager.createCycle({ churchId, name: 'January', startDate, endDate }),
    ).rejects.toThrow(OverlappingCycleError);
    expect(cycleRepository.create).not.toHaveBeenCalled();
  });

  it('opens the cycle and seeds staffing in the same transaction', async () => {
    const {
      manager,
      cycle,
      cycleRepository,
      eventRepository,
      participationRepository,
      staffingSeeder,
    } = createCycleHarness();
    vi.mocked(cycleRepository.getById).mockResolvedValue(cycle);
    vi.mocked(participationRepository.hasCycleStaffing).mockResolvedValue(
      false,
    );
    const event = new Event({
      id: EventId.from('event-1'),
      props: {
        churchId,
        cycleId,
        title: 'Service',
        start: fromDate({ date: new Date('2099-01-02T09:00:00Z') }),
        end: fromDate({ date: new Date('2099-01-02T10:00:00Z') }),
      },
    });
    const block = new EventTimeBlock({
      id: 'block-1',
      props: {
        churchId,
        eventId: event.id,
        label: 'Service',
        startTime: event.start,
        endTime: event.end,
      },
    });
    vi.mocked(eventRepository.listCycleEvents).mockResolvedValue([
      { event, eventTimeBlocks: [block] },
    ]);
    const setup = {
      entriesByMinistry: new Map(),
      directionByMinistry: new Map(),
      globalDefaultAllIn: false,
      timeZone: 'UTC',
    };
    vi.spyOn(staffingSeeder, 'loadSetup').mockResolvedValue(setup);
    const seed = vi.spyOn(staffingSeeder, 'seed').mockResolvedValue(undefined);
    await manager.openCycle({ churchId, cycleId });
    expect(cycleRepository.updateState).toHaveBeenCalledWith({
      churchId,
      cycleId,
      state: 'open',
      tx,
    });
    expect(seed).toHaveBeenCalledWith({
      churchId,
      eventTimeBlocks: [
        {
          eventId: event.id,
          eventTimeBlockId: block.id,
          sourceTemplateTimeBlockId: undefined,
          startTime: block.startTime,
          endTime: block.endTime,
        },
      ],
      setup,
      tx,
    });
  });

  it('schedules draft events when opening', async () => {
    const {
      manager,
      cycle,
      cycleRepository,
      eventRepository,
      participationRepository,
      staffingSeeder,
    } = createCycleHarness();
    const eventId = EventId.from('event-1');
    const event = new Event({
      id: eventId,
      props: {
        churchId,
        cycleId,
        title: 'Service',
        start: fromDate({ date: new Date('2099-01-02T09:00:00Z') }),
        end: fromDate({ date: new Date('2099-01-02T10:00:00Z') }),
      },
    });
    vi.mocked(cycleRepository.getById).mockResolvedValue(cycle);
    vi.mocked(participationRepository.hasCycleStaffing).mockResolvedValue(
      false,
    );
    vi.mocked(eventRepository.listCycleEvents).mockResolvedValue([
      {
        event,
        eventTimeBlocks: [
          new EventTimeBlock({
            props: {
              churchId,
              eventId,
              label: 'Service',
              startTime: event.start,
              endTime: event.end,
            },
          }),
        ],
      },
    ]);
    vi.spyOn(staffingSeeder, 'loadSetup').mockResolvedValue({
      entriesByMinistry: new Map(),
      directionByMinistry: new Map(),
      globalDefaultAllIn: false,
      timeZone: 'UTC',
    });
    vi.spyOn(staffingSeeder, 'seed').mockResolvedValue(undefined);
    await manager.openCycle({ churchId, cycleId });
    expect(eventRepository.updateEvent).toHaveBeenCalledWith({
      churchId,
      eventId,
      status: 'scheduled',
      tx,
    });
  });
  it('reads once which led Ministries serve, and tells each leader of theirs', async () => {
    const {
      manager,
      cycle,
      cycleRepository,
      eventRepository,
      participationRepository,
      ministrySchedulingSettingsRepository,
      volunteerRepository,
      staffingSeeder,
      notifications,
    } = createCycleHarness();
    const [kids, worship, parking] = ['kids', 'worship', 'parking'].map((id) =>
      MinistryId.from(id),
    ) as [MinistryId, MinistryId, MinistryId];
    const [ana, bia, caio] = ['ana', 'bia', 'caio'].map((id) =>
      UserId.from(id),
    ) as [UserId, UserId, UserId];
    cycleRepository.getById.mockResolvedValue(cycle);
    participationRepository.hasCycleStaffing.mockResolvedValue(false);
    eventRepository.listCycleEvents.mockResolvedValue([
      { event: makeEvent(), eventTimeBlocks: [makeBlock()] },
    ]);
    vi.spyOn(staffingSeeder, 'loadSetup').mockResolvedValue({
      entriesByMinistry: new Map(),
      directionByMinistry: new Map(),
      globalDefaultAllIn: false,
      timeZone: 'UTC',
    });
    vi.spyOn(staffingSeeder, 'seed').mockResolvedValue(undefined);
    volunteerRepository.listActiveMinistryLeaderships.mockResolvedValue([
      { userId: ana, ministryId: kids },
      { userId: ana, ministryId: worship },
      { userId: bia, ministryId: kids },
      { userId: caio, ministryId: parking },
    ]);
    const { listServing } = ministrySchedulingSettingsRepository;
    listServing.mockResolvedValue([worship, parking]);

    await manager.openCycle({ churchId, cycleId });

    expect(listServing).toHaveBeenCalledExactlyOnceWith({
      churchId,
      ministryIds: [kids, worship, parking],
      tx,
    });
    const told = (userId: UserId, ministryId: MinistryId) => ({
      tx,
      kind: 'cycle_ready_to_prepare',
      to: [{ userId, churchId }],
      data: { cycleId, ministryIds: [ministryId] },
    });
    expect(notifications.enqueue.mock.calls).toEqual([
      [told(ana, worship)],
      [told(caio, parking)],
    ]);
  });

  it('refuses to open a draft with existing staffing', async () => {
    const {
      manager,
      cycle,
      cycleRepository,
      eventRepository,
      participationRepository,
    } = createCycleHarness();
    vi.mocked(cycleRepository.getById).mockResolvedValue(cycle);
    vi.mocked(eventRepository.listCycleEvents).mockResolvedValue([
      {
        event: makeEvent(),
        eventTimeBlocks: [
          new EventTimeBlock({
            props: {
              churchId,
              eventId,
              label: 'Service',
              startTime: instant(start),
              endTime: instant(end),
            },
          }),
        ],
      },
    ]);
    vi.mocked(participationRepository.hasCycleStaffing).mockResolvedValue(true);
    await expect(manager.openCycle({ churchId, cycleId })).rejects.toThrow(
      DraftStaffingReconciliationRequiredError,
    );
    expect(cycleRepository.updateState).not.toHaveBeenCalled();
  });
  it('marks an expired cycle past when loading its details', async () => {
    const { manager, cycleRepository, eventRepository } = createCycleHarness();
    const expired = new Cycle({
      id: cycleId,
      props: {
        churchId,
        name: 'Expired',
        startDate: parseCalendarDay({ value: '2000-01-01' }),
        endDate: parseCalendarDay({ value: '2000-01-31' }),
      },
    });
    const past = new Cycle({
      id: cycleId,
      props: {
        churchId,
        name: 'Expired',
        startDate: parseCalendarDay({ value: '2000-01-01' }),
        endDate: parseCalendarDay({ value: '2000-01-31' }),
        state: 'past',
      },
    });
    vi.mocked(cycleRepository.getById).mockResolvedValue(expired);
    vi.mocked(cycleRepository.updateState).mockResolvedValue(past);
    vi.mocked(eventRepository.listCycleEvents).mockResolvedValue([]);

    await expect(manager.getCycle({ churchId, cycleId })).resolves.toEqual({
      cycle: past,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    expect(cycleRepository.updateState).toHaveBeenCalledWith({
      churchId,
      cycleId,
      state: 'past',
    });
  });
});

describe('DbPlanningEventManager', () => {
  it('applies a template to each matching day', async () => {
    const {
      manager,
      templateRepository,
      eventRepository,
      participationRepository,
    } = createPlanningEventHarness();
    const templateId = EventTemplateId.from('template-1');
    const blockId = TemplateTimeBlockId.from('template-block-1');
    const templateBlock = new TemplateTimeBlock({
      id: blockId,
      props: {
        churchId,
        templateId,
        label: 'Service',
        startTime: parseTimeOfDay({ value: '09:00' }),
        endTime: parseTimeOfDay({ value: '10:00' }),
        order: 0,
      },
    });
    const template = new EventTemplate({
      id: templateId,
      props: {
        churchId,
        name: 'Sunday',
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [templateBlock],
      },
    });
    vi.mocked(templateRepository.getByIds).mockResolvedValue([template]);
    vi.mocked(eventRepository.createEventTimeBlock).mockResolvedValue(
      eventTimeBlockId,
    );
    const result = await manager.generateFromTemplates({
      churchId,
      cycleId,
      templateIds: [templateId],
    });
    expect(result).toEqual({
      generatedEventCount: 4,
      generatedEventTimeBlockCount: 4,
      leftoverEventTimeBlocks: [],
    });
    expect(eventRepository.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceTemplateId: templateId,
        status: 'draft',
        tx,
      }),
    );
    expect(eventRepository.createEventTimeBlock).toHaveBeenCalledWith(
      expect.objectContaining({ sourceTemplateTimeBlockId: blockId, tx }),
    );
    expect(participationRepository.seedParticipations).toHaveBeenCalledTimes(4);
  });
  it('does not recreate generated blocks, including cancelled events, and regenerates missing dates', async () => {
    const { manager, templateRepository, eventRepository } =
      createPlanningEventHarness();
    const templateId = EventTemplateId.from('template-1');
    const blockId = TemplateTimeBlockId.from('template-block-1');
    const templateBlock = new TemplateTimeBlock({
      id: blockId,
      props: {
        churchId,
        templateId,
        label: 'Service',
        startTime: parseTimeOfDay({ value: '09:00' }),
        endTime: parseTimeOfDay({ value: '10:00' }),
        order: 0,
      },
    });
    const template = new EventTemplate({
      id: templateId,
      props: {
        churchId,
        name: 'Sunday',
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [templateBlock],
      },
    });
    vi.mocked(templateRepository.getByIds).mockResolvedValue([template]);
    const existing = [4, 11, 18, 25].map((day, index) => {
      const startTime = new Date(
        `2099-01-${String(day).padStart(2, '0')}T09:00:00Z`,
      );
      const endTime = new Date(
        `2099-01-${String(day).padStart(2, '0')}T10:00:00Z`,
      );
      const event = new Event({
        id: `event-${day}`,
        props: {
          churchId,
          cycleId,
          sourceTemplateId: templateId,
          title: 'Sunday',
          start: instant(startTime),
          end: instant(endTime),
          status: index === 0 ? 'cancelled' : 'draft',
        },
      });
      const block = new EventTimeBlock({
        id: `block-${day}`,
        props: {
          churchId,
          eventId: event.id,
          sourceTemplateTimeBlockId: blockId,
          startTime: instant(startTime),
          endTime: instant(endTime),
        },
      });
      return { event, eventTimeBlocks: [block] };
    });
    vi.mocked(eventRepository.listCycleEvents).mockResolvedValue(existing);
    const input = { churchId, cycleId, templateIds: [templateId] };
    await expect(manager.generateFromTemplates(input)).resolves.toEqual({
      generatedEventCount: 0,
      generatedEventTimeBlockCount: 0,
      leftoverEventTimeBlocks: [],
    });
    expect(eventRepository.createEvent).not.toHaveBeenCalled();
    vi.mocked(eventRepository.listCycleEvents).mockResolvedValue(
      existing.slice(1),
    );
    vi.mocked(eventRepository.createEventTimeBlock).mockResolvedValue(
      eventTimeBlockId,
    );
    await expect(manager.generateFromTemplates(input)).resolves.toEqual({
      generatedEventCount: 1,
      generatedEventTimeBlockCount: 1,
      leftoverEventTimeBlocks: [],
    });
  });
  it('refuses to apply templates to an open cycle without writing', async () => {
    const { manager, cycleRepository, eventRepository } =
      createPlanningEventHarness();
    vi.mocked(cycleRepository.getById).mockResolvedValue(
      makeCycle({ state: 'open' }),
    );
    await expect(
      manager.generateFromTemplates({
        churchId,
        cycleId,
        templateIds: [EventTemplateId.from('template-1')],
      }),
    ).rejects.toThrow(IllegalStateTransitionError);
    expect(eventRepository.createEvent).not.toHaveBeenCalled();
  });
  it('creates a draft event and seeds participations in the same transaction', async () => {
    const { manager, eventRepository, participationRepository } =
      createPlanningEventHarness();
    const result = await manager.createEvent({
      churchId,
      actingUserId,
      cycleId,
      title: 'Service',
      start,
      end,
      eventTimeBlocks: [{ label: 'Whole', startTime: start, endTime: end }],
    });
    expect(result.event.title).toBe('Service');
    expect(eventRepository.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({ churchId, cycleId, status: 'draft', tx }),
    );
    expect(participationRepository.seedParticipations).toHaveBeenCalledWith({
      churchId,
      cycleId,
      eventId,
      tx,
    });
  });
  it('accepts a selected church calendar day whose UTC bounds cross midnight', async () => {
    const { manager, churchRepository, eventRepository } =
      createPlanningEventHarness();
    vi.mocked(churchRepository.getById).mockResolvedValue(
      new Church({
        id: churchId,
        props: {
          name: 'Church',
          slug: 'church',
          timezone: 'America/Sao_Paulo',
        },
      }),
    );
    vi.mocked(eventRepository.createEvent).mockImplementation(
      async (input) =>
        new Event({
          id: eventId,
          props: {
            churchId: input.churchId,
            cycleId: input.cycleId,
            title: input.title,
            start: instant(input.start),
            end: instant(input.end),
            status: input.status,
          },
        }),
    );
    const localStart = new Date('2099-01-02T03:00:00Z');
    const localEnd = new Date('2099-01-03T02:59:59.999Z');
    const result = await manager.createEvent({
      churchId,
      actingUserId,
      cycleId,
      title: 'Local day',
      start: localStart,
      end: localEnd,
      eventTimeBlocks: [
        { label: 'Local day', startTime: localStart, endTime: localEnd },
      ],
    });
    expect(result.event.start).toBe('2099-01-02T03:00:00.000Z');
    expect(result.event.end).toBe('2099-01-03T02:59:59.999Z');
  });
  it('refuses a create on a past cycle without writing', async () => {
    const { manager, cycleRepository, eventRepository } =
      createPlanningEventHarness();
    vi.mocked(cycleRepository.getById).mockResolvedValue(
      makeCycle({ state: 'past' }),
    );
    await expect(
      manager.createEvent({
        churchId,
        actingUserId,
        cycleId,
        title: 'Service',
        start,
        end,
        eventTimeBlocks: [{ label: 'Whole', startTime: start, endTime: end }],
      }),
    ).rejects.toThrow(IllegalStateTransitionError);
    expect(eventRepository.createEvent).not.toHaveBeenCalled();
  });
  it('rejects events outside the cycle or in a past cycle without writing', async () => {
    const { manager, cycleRepository, eventRepository } =
      createPlanningEventHarness();
    await expect(
      manager.createEvent({
        churchId,
        actingUserId,
        cycleId,
        title: 'Outside',
        start: new Date('2099-03-01T09:00:00Z'),
        end: new Date('2099-03-01T10:00:00Z'),
        eventTimeBlocks: [
          {
            label: 'Outside',
            startTime: new Date('2099-03-01T09:00:00Z'),
            endTime: new Date('2099-03-01T10:00:00Z'),
          },
        ],
      }),
    ).rejects.toThrow(EventOutsideCycleError);
    vi.mocked(cycleRepository.getById).mockResolvedValue(
      makeCycle({ state: 'past' }),
    );
    await expect(
      manager.createEvent({
        churchId,
        actingUserId,
        cycleId,
        title: 'Past',
        start,
        end,
        eventTimeBlocks: [{ label: 'Past', startTime: start, endTime: end }],
      }),
    ).rejects.toThrow(IllegalStateTransitionError);
    expect(eventRepository.createEvent).not.toHaveBeenCalled();
  });
  it('rejects another cycle’s event without writing', async () => {
    const { manager, eventRepository } = createPlanningEventHarness();
    vi.mocked(eventRepository.getEvent).mockResolvedValue(
      makeEvent({ owner: CycleId.from('other') }),
    );
    await expect(
      manager.updateEvent({
        churchId,
        cycleId,
        eventId,
        title: 'Changed',
        start,
        end,
        eventTimeBlocks: [{ label: 'Changed', startTime: start, endTime: end }],
      }),
    ).rejects.toThrow('Event not found');
    await expect(
      manager.deleteEvent({ churchId, cycleId, eventId }),
    ).rejects.toThrow('Event not found');
    await expect(
      manager.createEventTimeBlock({
        churchId,
        cycleId,
        eventId,
        startTime: start,
        endTime: end,
      }),
    ).rejects.toThrow('Event not found');
    expect(eventRepository.updateEvent).not.toHaveBeenCalled();
    expect(eventRepository.deleteEvent).not.toHaveBeenCalled();
  });
  it('deletes draft events', async () => {
    const { manager, eventRepository } = createPlanningEventHarness();
    await manager.deleteEvent({ churchId, cycleId, eventId });
    expect(eventRepository.deleteEvent).toHaveBeenCalledWith({
      churchId,
      eventId,
      tx,
    });
  });
  it('refuses editing or deleting an open Cycle event', async () => {
    const { manager, cycleRepository, eventRepository } =
      createPlanningEventHarness();
    vi.mocked(cycleRepository.getById).mockResolvedValue(
      makeCycle({ state: 'open' }),
    );
    vi.mocked(eventRepository.getEvent).mockResolvedValue(
      makeEvent({ status: 'scheduled' }),
    );
    await expect(
      manager.updateEvent({
        churchId,
        cycleId,
        eventId,
        title: 'Changed',
        start,
        end,
        eventTimeBlocks: [{ label: 'Changed', startTime: start, endTime: end }],
      }),
    ).rejects.toThrow(IllegalStateTransitionError);
    await expect(
      manager.deleteEvent({ churchId, cycleId, eventId }),
    ).rejects.toThrow(IllegalStateTransitionError);
    vi.mocked(eventRepository.getEvent).mockResolvedValue(makeEvent());
    await expect(
      manager.updateEvent({
        churchId,
        cycleId,
        eventId,
        title: 'Changed',
        start,
        end,
        eventTimeBlocks: [{ label: 'Changed', startTime: start, endTime: end }],
      }),
    ).rejects.toThrow(IllegalStateTransitionError);
    expect(eventRepository.updateEvent).not.toHaveBeenCalled();
  });
  it('creates, updates and deletes event time blocks within the transaction', async () => {
    const { manager, eventTimeBlockRepository } = createPlanningEventHarness();
    const input = { churchId, cycleId, eventId };
    expect(
      (
        await manager.createEventTimeBlock({
          ...input,
          startTime: start,
          endTime: end,
          label: 'Worship',
        })
      ).label,
    ).toBe('Worship');
    await manager.updateEventTimeBlock({
      ...input,
      eventTimeBlockId,
      label: 'Renamed',
    });
    expect(eventTimeBlockRepository.update).toHaveBeenCalledWith({
      churchId,
      eventTimeBlockId,
      input: { startTime: undefined, endTime: undefined, label: 'Renamed' },
      tx,
    });
    vi.mocked(eventTimeBlockRepository.listByEvent).mockResolvedValue([
      makeBlock(),
      makeBlock(),
    ]);
    await manager.deleteEventTimeBlock({ ...input, eventTimeBlockId });
    expect(eventTimeBlockRepository.deleteById).toHaveBeenCalledWith({
      churchId,
      eventTimeBlockId,
      tx,
    });
  });
  it('protects the last event time block and checks ownership', async () => {
    const { manager, eventTimeBlockRepository } = createPlanningEventHarness();
    const input = { churchId, cycleId, eventId, eventTimeBlockId };
    vi.mocked(eventTimeBlockRepository.listByEvent).mockResolvedValue([
      makeBlock(),
    ]);
    await expect(manager.deleteEventTimeBlock(input)).rejects.toThrow(
      LastRemainingEventTimeBlockError,
    );
    vi.mocked(eventTimeBlockRepository.getById).mockResolvedValue(
      makeBlock({ owner: EventId.from('other') }),
    );
    await expect(
      manager.updateEventTimeBlock({ ...input, label: 'Wrong' }),
    ).rejects.toThrow('EventTimeBlock not found');
    expect(eventTimeBlockRepository.deleteById).not.toHaveBeenCalled();
    expect(eventTimeBlockRepository.update).not.toHaveBeenCalled();
  });
  it('rejects event time block edits after the cycle is opened', async () => {
    const {
      manager,
      cycleRepository,
      eventRepository,
      eventTimeBlockRepository,
    } = createPlanningEventHarness();
    vi.mocked(cycleRepository.getById).mockResolvedValue(
      makeCycle({ state: 'open' }),
    );
    vi.mocked(eventRepository.getEvent).mockResolvedValue(
      makeEvent({ status: 'scheduled' }),
    );
    const input = { churchId, cycleId, eventId, eventTimeBlockId };
    await expect(
      manager.createEventTimeBlock({
        churchId,
        cycleId,
        eventId,
        startTime: start,
        endTime: end,
      }),
    ).rejects.toThrow(IllegalStateTransitionError);
    await expect(
      manager.updateEventTimeBlock({ ...input, label: 'Changed' }),
    ).rejects.toThrow(IllegalStateTransitionError);
    await expect(manager.deleteEventTimeBlock(input)).rejects.toThrow(
      IllegalStateTransitionError,
    );
    expect(eventTimeBlockRepository.update).not.toHaveBeenCalled();
  });
});
