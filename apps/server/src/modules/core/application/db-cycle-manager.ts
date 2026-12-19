import {
  addCalendarDays,
  addCalendarMonths,
  compareCalendarDays,
  firstOfMonth,
  fromDateColumn,
  isDayBeforeToday,
  now,
  today,
} from '@lunalabs/time';
import type { MinistryId } from '../domain/branded-ids/ministry-id';
import type {
  CycleOpenInput,
  ICalendarChange,
} from '../domain/contracts/application/calendar-change';
import type {
  CreateCycleManagerInput,
  CycleDetails,
  CycleOpenSummary,
  DbCycleManagerDependencies,
  DeleteCycleManagerInput,
  EnsureResolvedCycleInput,
  GetCycleAnchorsManagerInput,
  GetCycleManagerInput,
  GetOpenSummaryManagerInput,
  ICycleManager,
  ListCyclesManagerInput,
  LoadOpenableCycleInput,
  OpenableCycle,
  OpenCycleManagerInput,
  SuggestNextCycleInput,
  UpdateCycleManagerInput,
} from '../domain/contracts/application/cycle-manager';
import type {
  IServedModule,
  ListServingMinistriesInput,
} from '../domain/contracts/application/served-module';
import type { ActuallyServesRepository } from '../domain/contracts/infrastructure/actually-serves.repository';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '../domain/contracts/infrastructure/cycle.repository';
import type { PlanningEventRepository } from '../domain/contracts/infrastructure/planning-event.repository';
import {
  Cycle,
  type CycleAnchors,
  type CycleList,
  type CyclePeriod,
  type CycleState,
  type NextCycleSuggestion,
} from '../domain/entities/cycle';
import { CycleAlreadyEndedError } from '../domain/errors/cycle-already-ended';
import { EmptyCycleError } from '../domain/errors/empty-cycle';
import { EventOutsideCycleError } from '../domain/errors/event-outside-cycle';
import { IllegalStateTransitionError } from '../domain/errors/illegal-state-transition';
import { InvalidCycleEventsError } from '../domain/errors/invalid-cycle-events';
import { OverlappingCycleError } from '../domain/errors/overlapping-cycle';
import { isModuleOn } from '../domain/module-state';
import { assertEventGraph } from '../domain/services/planning/event-graph';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The day after the latest Cycle, never before this month, to its month's end. */
export function suggestNextCycle({
  latestEnd,
  churchToday,
}: SuggestNextCycleInput): NextCycleSuggestion {
  const thisMonth = firstOfMonth({ day: churchToday });
  const afterLatest = latestEnd
    ? addCalendarDays({ day: latestEnd, days: 1 })
    : thisMonth;
  const startDate =
    compareCalendarDays({ left: afterLatest, right: thisMonth }) < 0
      ? thisMonth
      : afterLatest;
  return {
    startDate,
    endDate: addCalendarDays({
      day: addCalendarMonths({ day: startDate, months: 1 }),
      days: -1,
    }),
    isDue:
      compareCalendarDays({
        left: startDate,
        right: addCalendarMonths({ day: churchToday, months: 2 }),
      }) < 0,
  };
}

const PERIOD_STATES: Record<CyclePeriod, CycleState[]> = {
  current: ['draft', 'open'],
  past: ['past'],
};

export class DbCycleManager implements ICycleManager {
  private readonly cycleRepository: CycleRepository;
  private readonly eventRepository: PlanningEventRepository;
  private readonly churchRepository: ChurchRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly actuallyServesRepository: ActuallyServesRepository;
  private readonly calendarChanges: ICalendarChange[];
  private readonly servedModules: IServedModule[];

  constructor({
    cycleRepository,
    eventRepository,
    churchRepository,
    unitOfWork,
    actuallyServesRepository,
    calendarChanges,
    servedModules,
  }: DbCycleManagerDependencies) {
    this.cycleRepository = cycleRepository;
    this.eventRepository = eventRepository;
    this.churchRepository = churchRepository;
    this.unitOfWork = unitOfWork;
    this.actuallyServesRepository = actuallyServesRepository;
    this.calendarChanges = calendarChanges;
    this.servedModules = servedModules;
  }

  async createCycle(input: CreateCycleManagerInput): Promise<Cycle> {
    // The desired aggregate refuses a reversed range before any write.
    new Cycle({
      props: {
        churchId: input.churchId,
        name: input.name,
        startDate: fromDateColumn({ date: input.startDate }),
        endDate: fromDateColumn({ date: input.endDate }),
      },
    });

    // Past from its first read, it could never be edited or deleted.
    const church = await this.churchRepository.getById({ id: input.churchId });
    const lastDay = fromDateColumn({ date: input.endDate });
    if (
      isDayBeforeToday({
        day: lastDay,
        instant: now(),
        timeZone: church.timezone,
      })
    ) {
      throw new CycleAlreadyEndedError();
    }

    return this.unitOfWork.run(async (tx) => {
      await this.cycleRepository.acquireChurchLock({
        churchId: input.churchId,
        tx,
      });

      const overlaps = await this.cycleRepository.findOverlapping({
        churchId: input.churchId,
        startDate: input.startDate,
        endDate: input.endDate,
        tx,
      });

      if (overlaps.length > 0) {
        throw new OverlappingCycleError({ conflictingCycles: overlaps });
      }

      return this.cycleRepository.create({
        ...input,
        tx,
      });
    });
  }

  async listCycles(input: ListCyclesManagerInput): Promise<CycleList> {
    const church = await this.churchRepository.getById({ id: input.churchId });
    const churchToday = today({ instant: now(), timeZone: church.timezone });
    // Resolved before the state filter, so a Cycle that elapsed while still
    // stored as Draft or Open is found and counted as Past.
    await this.cycleRepository.resolveElapsed({
      churchId: input.churchId,
      today: churchToday,
    });
    const [cycles, counts] = await Promise.all([
      this.cycleRepository.list({
        churchId: input.churchId,
        states: input.state
          ? [input.state]
          : input.period
            ? PERIOD_STATES[input.period]
            : undefined,
        search: input.search,
        from: input.from,
        to: input.to,
      }),
      this.cycleRepository.countByState({ churchId: input.churchId }),
    ]);

    const narrowed = Boolean(input.search || input.from || input.to);
    const [eventCounts, latestEnd, pastMatching, anchors] = await Promise.all([
      this.cycleRepository.countEvents({
        churchId: input.churchId,
        cycleIds: cycles.map((listed) => listed.id),
      }),
      this.cycleRepository.findLatestEnd({ churchId: input.churchId }),
      narrowed
        ? this.cycleRepository.count({
            churchId: input.churchId,
            states: ['past'],
            search: input.search,
            from: input.from,
            to: input.to,
          })
        : counts.past,
      this.cycleRepository.findAnchors({
        churchId: input.churchId,
        today: churchToday,
      }),
    ]);

    return {
      cycles,
      counts,
      eventCounts,
      pastMatching,
      currentCycleId: anchors.current?.id ?? null,
      next: suggestNextCycle({ latestEnd, churchToday }),
    };
  }

  async getCycleAnchors(
    input: GetCycleAnchorsManagerInput,
  ): Promise<CycleAnchors> {
    const church = await this.churchRepository.getById({ id: input.churchId });
    const churchToday = today({ instant: now(), timeZone: church.timezone });
    // Both anchors end on or after today, so neither needs lazy Past resolution.
    return this.cycleRepository.findAnchors({
      churchId: input.churchId,
      today: churchToday,
    });
  }

  async getCycle(input: GetCycleManagerInput): Promise<CycleDetails> {
    const church = await this.churchRepository.getById({ id: input.churchId });
    const cycle = await this.ensureResolvedCycle({
      cycle: await this.cycleRepository.getById(input),
      churchTimeZone: church.timezone,
    });
    const events = await this.eventRepository.listCycleEvents({
      churchId: input.churchId,
      cycleId: input.cycleId,
    });
    // A cancelled Event takes its EventTimeBlocks with it, whatever theirs say.
    const planned = events.filter(({ event }) => event.status !== 'cancelled');
    const counts = {
      eventCount: planned.length,
      eventTimeBlockCount: planned
        .flatMap(({ eventTimeBlocks }) => eventTimeBlocks)
        .filter(({ status }) => status !== 'cancelled').length,
    };

    return { cycle, events, counts };
  }

  async getOpenSummary(
    input: GetOpenSummaryManagerInput,
  ): Promise<CycleOpenSummary> {
    const { churchId, cycleId, modulesOn } = input;
    const church = await this.churchRepository.getById({ id: churchId });

    // Read-only and unlocked: advisory facts that Open recomputes under the lock.
    return this.unitOfWork.run(async (tx) => {
      const { draftEvents } = await this.loadOpenableCycle({
        ...input,
        timeZone: church.timezone,
        tx,
      });
      const prefilled = new Set<MinistryId>();
      // Sequential: concurrent queries on one transaction connection warn in pg.
      for (const calendarChange of this.calendarChanges) {
        const { module } = calendarChange;
        if (!isModuleOn({ module, modulesOn })) continue;
        const ministryIds = await calendarChange.previewOpen({
          churchId,
          cycleId,
          draftEvents,
          timeZone: church.timezone,
          tx,
        });
        for (const ministryId of ministryIds) prefilled.add(ministryId);
      }
      return {
        eventCount: draftEvents.length,
        prefilledMinistryCount: prefilled.size,
      };
    });
  }

  async openCycle(input: OpenCycleManagerInput): Promise<void> {
    const church = await this.churchRepository.getById({ id: input.churchId });

    await this.unitOfWork.run(async (tx) => {
      // Serializes Open with every Cycle and Event writer of this Church, so
      // two simultaneous Opens can't both read `draft`: the second waits for
      // the first's commit, then observes `open` and is refused.
      await this.cycleRepository.acquireChurchLock({
        churchId: input.churchId,
        tx,
      });

      const { cycle, draftEvents } = await this.loadOpenableCycle({
        ...input,
        timeZone: church.timezone,
        tx,
      });

      const opening: CycleOpenInput = {
        ...input,
        draftEvents,
        timeZone: church.timezone,
        tx,
      };
      for (const calendarChange of this.calendarChanges) {
        const refusal = await calendarChange.guardOpen(opening);
        if (refusal) throw refusal;
      }

      cycle.open();
      await this.cycleRepository.updateState({
        churchId: input.churchId,
        cycleId: input.cycleId,
        state: cycle.state,
        tx,
      });

      // Sequential: concurrent queries on one transaction connection warn in pg.
      for (const eventGroup of draftEvents) {
        await this.eventRepository.updateEvent({
          churchId: input.churchId,
          eventId: eventGroup.event.id,
          status: 'scheduled',
          tx,
        });
      }

      await this.actuallyServesRepository.copyUsual({
        churchId: input.churchId,
        eventTimeBlockIds: draftEvents.flatMap(({ eventTimeBlocks }) =>
          eventTimeBlocks.map(({ id }) => id),
        ),
        listServing: ({ ministryIds }) =>
          this.listServingAtOpen({ churchId: input.churchId, ministryIds, tx }),
        tx,
      });

      for (const calendarChange of this.calendarChanges) {
        await calendarChange.applyOpen(opening);
      }
    });
  }

  async updateCycle(input: UpdateCycleManagerInput): Promise<Cycle> {
    const church = await this.churchRepository.getById({ id: input.churchId });
    // The desired aggregate refuses a reversed range before any write.
    const desired = new Cycle({
      props: {
        churchId: input.churchId,
        name: input.name,
        startDate: fromDateColumn({ date: input.startDate }),
        endDate: fromDateColumn({ date: input.endDate }),
      },
    });

    return this.unitOfWork.run(async (tx) => {
      // Event writers, Apply, Open and delete hold the same lock, so the state,
      // range and owned Events read below stay true until this commits.
      await this.cycleRepository.acquireChurchLock({
        churchId: input.churchId,
        tx,
      });

      const cycle = await this.ensureResolvedCycle({
        cycle: await this.cycleRepository.getById({ ...input, tx }),
        churchTimeZone: church.timezone,
        tx,
      });

      if (cycle.state !== 'draft') {
        throw new IllegalStateTransitionError({
          from: cycle.state,
          to: 'edited',
        });
      }

      const overlaps = await this.cycleRepository.findOverlapping({
        churchId: input.churchId,
        startDate: input.startDate,
        endDate: input.endDate,
        excludeCycleId: input.cycleId,
        tx,
      });

      if (overlaps.length > 0) {
        throw new OverlappingCycleError({ conflictingCycles: overlaps });
      }

      // Events are never moved to fit: any excluded start refuses the edit.
      const outside = (
        await this.eventRepository.listCycleEvents({
          churchId: input.churchId,
          cycleId: input.cycleId,
          tx,
        })
      )
        .map((eventGroup) => eventGroup.event)
        .filter(
          (event) =>
            !desired.containsDate({
              instant: event.start,
              timeZone: church.timezone,
            }),
        );

      if (outside.length > 0) {
        throw new EventOutsideCycleError({ outsideEvents: outside });
      }

      return this.cycleRepository.update({ ...input, tx });
    });
  }

  async deleteCycle(input: DeleteCycleManagerInput): Promise<void> {
    const church = await this.churchRepository.getById({ id: input.churchId });

    await this.unitOfWork.run(async (tx) => {
      // The Event-count the admin confirmed is informational: the owned graph
      // is whatever exists once the lock is held.
      await this.cycleRepository.acquireChurchLock({
        churchId: input.churchId,
        tx,
      });

      const cycle = await this.ensureResolvedCycle({
        cycle: await this.cycleRepository.getById({ ...input, tx }),
        churchTimeZone: church.timezone,
        tx,
      });

      if (cycle.state !== 'draft') {
        throw new IllegalStateTransitionError({
          from: cycle.state,
          to: 'deleted',
        });
      }

      await this.cycleRepository.delete({ ...input, tx });
    });
  }

  /**
   * A Draft Cycle with at least one Event, every saved graph passing the
   * shared final-graph rules; refused otherwise, before anything is written.
   */
  private async loadOpenableCycle({
    churchId,
    cycleId,
    timeZone,
    tx,
  }: LoadOpenableCycleInput): Promise<OpenableCycle> {
    const cycle = await this.ensureResolvedCycle({
      cycle: await this.cycleRepository.getById({ churchId, cycleId, tx }),
      churchTimeZone: timeZone,
      tx,
    });
    if (cycle.state !== 'draft') {
      throw new IllegalStateTransitionError({ from: cycle.state, to: 'open' });
    }

    const draftEvents = (
      await this.eventRepository.listCycleEvents({ churchId, cycleId, tx })
    ).filter((eventGroup) => eventGroup.event.status === 'draft');
    if (draftEvents.length === 0) {
      throw new EmptyCycleError();
    }

    const invalidEvents = draftEvents.filter((eventGroup) => {
      try {
        assertEventGraph({
          graph: {
            start: eventGroup.event.start,
            end: eventGroup.event.end,
            eventTimeBlocks: eventGroup.eventTimeBlocks,
          },
          cycle,
          timeZone,
        });
        return false;
      } catch {
        return true;
      }
    });
    if (invalidEvents.length > 0) {
      throw new InvalidCycleEventsError({
        invalidEvents: invalidEvents.map((eventGroup) => eventGroup.event),
      });
    }

    return { cycle, draftEvents };
  }

  private async ensureResolvedCycle({
    cycle,
    churchTimeZone,
    tx,
  }: EnsureResolvedCycleInput): Promise<Cycle> {
    if (cycle.state === 'past') {
      return cycle;
    }

    const churchToday = today({ instant: now(), timeZone: churchTimeZone });

    // endDate is the Cycle's last day: it elapses on the following Church day.
    if (compareCalendarDays({ left: churchToday, right: cycle.endDate }) <= 0) {
      return cycle;
    }

    return this.cycleRepository.updateState({
      churchId: cycle.churchId,
      cycleId: cycle.id,
      state: 'past',
      tx,
    });
  }

  /** The Ministries some served Module lists as serving now, each once. */
  private async listServingAtOpen(
    input: ListServingMinistriesInput,
  ): Promise<MinistryId[]> {
    const serving = new Set<MinistryId>();
    // Sequential: concurrent queries on one transaction connection warn in pg.
    for (const servedModule of this.servedModules) {
      for (const ministryId of await servedModule.listServingMinistries(input))
        serving.add(ministryId);
    }
    return [...serving];
  }
}
