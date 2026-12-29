import { NotFoundError } from '@lunalabs/building-blocks';
import {
  compareCalendarDays,
  fromDate,
  fromDateColumn,
  now,
  today,
} from '@lunalabs/time';
import type {
  IScheduleChangeReader,
  ParticipationStaffingView,
} from '../domain/contracts/application/schedule-change-reader';
import type {
  DbScheduleReadModelDependencies,
  FindFirstSwapRequestInput,
  GetParticipationCompletionInput,
  GetScheduleInput,
  GetScheduleInsightsInput,
  IScheduleReadModel,
  ListScheduleSummariesInput,
  ListSchedulesInput,
  LoadScheduleListFactsInput,
  ParticipationCompletionView,
  ScheduleDetailView,
  ScheduleInsightsView,
  ScheduleKeyInput,
  ScheduleListFacts,
  ScheduleListPage,
  ScheduleListPeriod,
  ScheduleStageCounts,
  ScheduleSummaryView,
  ScheduleSwapRequestView,
  ScheduleView,
  ToScheduleViewInput,
} from '../domain/contracts/application/schedule-read-model';
import type {
  MinistryParticipationRepository,
  ScheduleCountRow,
} from '../domain/contracts/infrastructure/ministry-participation.repository';
import { selectPublishParticipations } from '../domain/publish-participations';
import {
  decodeScheduleListCursor,
  encodeScheduleListCursor,
} from '../domain/schedule-list-cursor';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { CycleState } from '@/modules/core/domain/entities/cycle';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

function scheduleKey({ ministryId, cycleId }: ScheduleKeyInput): string {
  return `${ministryId}:${cycleId}`;
}

/** Cycles the Home trend charts read: about half a year of monthly Cycles. */
const SCHEDULE_INSIGHTS_CYCLE_LIMIT = 6;

const SCHEDULE_LIST_PERIOD_CYCLE_STATES: Record<
  ScheduleListPeriod,
  CycleState[]
> = {
  current: ['open'],
  past: ['past'],
  all: ['open', 'past'],
};

/** The completion facts alone: `gapCount` is for the publisher. */
function toCompletionView({
  gapCount: _gapCount,
  ...completion
}: ParticipationStaffingView): ParticipationCompletionView {
  return completion;
}

export class DbScheduleReadModel implements IScheduleReadModel {
  private readonly churchRepository: ChurchRepository;
  private readonly eventRepository: PlanningEventRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly scheduleChangeReader: IScheduleChangeReader;

  constructor({
    churchRepository,
    eventRepository,
    ministryRepository,
    participationRepository,
    unitOfWork,
    scheduleChangeReader,
  }: DbScheduleReadModelDependencies) {
    this.churchRepository = churchRepository;
    this.eventRepository = eventRepository;
    this.ministryRepository = ministryRepository;
    this.participationRepository = participationRepository;
    this.unitOfWork = unitOfWork;
    this.scheduleChangeReader = scheduleChangeReader;
  }

  async getCompletion(
    input: GetParticipationCompletionInput,
  ): Promise<ParticipationCompletionView> {
    const staffing = await this.unitOfWork.run((tx) =>
      this.scheduleChangeReader.readParticipationCompletion({
        churchId: input.churchId,
        participationId: input.participationId,
        tx,
      }),
    );
    return toCompletionView(staffing);
  }

  async listScheduleSummaries(
    input: ListScheduleSummariesInput,
  ): Promise<ScheduleSummaryView[]> {
    await this.ministryRepository.getById({
      churchId: input.churchId,
      id: input.ministryId,
    });

    const rows = await this.participationRepository.listScheduleSummaries({
      churchId: input.churchId,
      ministryId: input.ministryId,
    });

    return rows.map((row) => ({
      cycleId: row.cycleId as ScheduleSummaryView['cycleId'],
      name: row.name,
      startDate: row.startDate,
      endDate: row.endDate,
      isPartOf: row.isPartOf,
      eventCount: row.eventCount,
      eventTimeBlockCount: row.eventTimeBlockCount,
      status: row.status,
      availabilityRequestedForAll: row.availabilityRequestedForAll,
      availabilityRequestedForAny: row.availabilityRequestedForAny,
    }));
  }

  async listSchedules({
    churchId,
    visibleTo,
    filters: { period, ...filters },
    cursor,
    limit,
  }: ListSchedulesInput): Promise<ScheduleListPage> {
    const [ministries, stageCounts, page] = await Promise.all([
      this.ministryRepository.listVisible({ churchId, visibleTo }),
      this.participationRepository.countCurrentSchedulesByStage({
        churchId,
        visibleTo,
      }),
      this.participationRepository.listScheduleRows({
        churchId,
        visibleTo,
        ...filters,
        cycleStates: SCHEDULE_LIST_PERIOD_CYCLE_STATES[period],
        after: cursor ? decodeScheduleListCursor({ cursor }) : undefined,
        limit,
      }),
    ]);
    const counts: ScheduleStageCounts = {
      // biome-ignore lint/style/useNamingConvention: stage names are the wire keys
      to_prepare: 0,
      asking: 0,
      assigning: 0,
      published: 0,
      // biome-ignore lint/style/useNamingConvention: stage names are the wire keys
      not_serving: 0,
    };
    for (const { stage, count } of stageCounts) counts[stage] = count;

    // Only the page's rows pay for their facts and change counts, once per page.
    const facts = await this.loadScheduleListFacts({
      churchId,
      schedules: page.rows.map(({ ministry, cycle }) => ({
        ministryId: ministry.id,
        cycleId: cycle.id,
      })),
    });
    const schedules = page.rows.map((row) =>
      this.toScheduleView({ ...row, facts }),
    );

    return {
      schedules,
      nextCursor: page.next && encodeScheduleListCursor(page.next),
      counts,
      options: {
        ministries: ministries.map(({ id, name }) => ({ id, name })),
      },
      firstSwapRequest: await this.findFirstSwapRequest({
        churchId,
        ministries,
      }),
    };
  }

  private async findFirstSwapRequest({
    churchId,
    ministries,
  }: FindFirstSwapRequestInput): Promise<ScheduleSwapRequestView | undefined> {
    if (ministries.length === 0) return undefined;
    // Soonest first.
    const [first] =
      await this.participationRepository.countScheduleOpenSwapRequests({
        churchId,
        ministryIds: ministries.map(({ id }) => id),
      });
    const ministry = ministries.find(({ id }) => id === first?.ministryId);
    if (!first || !ministry) return undefined;
    return {
      ministryId: first.ministryId,
      ministryName: ministry.name,
      cycleId: first.cycleId,
      count: first.count,
      shiftStart: fromDate({ date: first.firstShiftStart }),
    };
  }

  async getScheduleInsights({
    churchId,
    visibleTo,
  }: GetScheduleInsightsInput): Promise<ScheduleInsightsView> {
    const [church, rows] = await Promise.all([
      this.churchRepository.getById({ id: churchId }),
      this.participationRepository.listCycleStaffing({
        churchId,
        visibleTo,
        cycleLimit: SCHEDULE_INSIGHTS_CYCLE_LIMIT,
      }),
    ]);
    const cycles = rows.map(({ startDate, endDate, ...row }) => ({
      ...row,
      startDate: fromDateColumn({ date: startDate }),
      endDate: fromDateColumn({ date: endDate }),
    }));
    const churchDay = today({ instant: now(), timeZone: church.timezone });
    const focus =
      cycles.find(
        ({ startDate, endDate }) =>
          compareCalendarDays({ left: startDate, right: churchDay }) <= 0 &&
          compareCalendarDays({ left: churchDay, right: endDate }) <= 0,
      ) ?? cycles.at(-1);
    if (!focus) return { cycles, focus: null };
    const ministries = await this.participationRepository.listMinistryStaffing({
      churchId,
      visibleTo,
      cycleId: focus.cycleId as CycleId,
    });
    return {
      cycles,
      focus: { cycleId: focus.cycleId, name: focus.name, ministries },
    };
  }

  async getSchedule({
    churchId,
    visibleTo,
    ministryId,
    cycleId,
  }: GetScheduleInput): Promise<ScheduleDetailView> {
    const {
      rows: [row],
    } = await this.participationRepository.listScheduleRows({
      churchId,
      visibleTo,
      ministryId,
      cycleId,
      cycleStates: ['open', 'past'],
      limit: 1,
    });
    if (!row) throw new NotFoundError('Schedule not found');
    const facts = await this.loadScheduleListFacts({
      churchId,
      schedules: [{ ministryId, cycleId }],
    });
    const assignedCount = await this.countToPublish({
      churchId,
      ministryId,
      cycleId,
    });
    return { ...this.toScheduleView({ ...row, facts }), assignedCount };
  }

  /** Counted over the publisher's own selection, at a fixed number of reads. */
  private countToPublish({
    churchId,
    ministryId,
    cycleId,
  }: Pick<GetScheduleInput, 'churchId' | 'ministryId' | 'cycleId'>) {
    return this.unitOfWork.run(async (tx) => {
      const events = await this.eventRepository.listCycleEvents({
        churchId,
        cycleId,
        tx,
      });
      const participations =
        await this.participationRepository.listByMinistryEvents({
          churchId,
          ministryId,
          eventIds: events.map(({ event }) => event.id),
          tx,
        });
      return this.scheduleChangeReader.countActiveAssignments({
        churchId,
        participations: selectPublishParticipations({ events, participations }),
        tx,
      });
    });
  }

  private toScheduleView({
    ministry,
    cycle,
    stage,
    facts,
  }: ToScheduleViewInput): ScheduleView {
    const key = scheduleKey({ ministryId: ministry.id, cycleId: cycle.id });
    const affectedVolunteerCount = facts.changeCountBySchedule.get(key) ?? 0;
    const view: ScheduleView = {
      ministry,
      cycle,
      stage,
      lateMarkCount: facts.lateMarksBySchedule.get(key) ?? 0,
      openSwapRequestCount: facts.swapCountBySchedule.get(key) ?? 0,
      gapCount: facts.gapCountBySchedule.get(key) ?? 0,
      affectedVolunteerCount,
      canAssemble:
        stage !== 'not_serving' ||
        affectedVolunteerCount > 0 ||
        (facts.assignmentCountBySchedule.get(key) ?? 0) > 0,
    };
    if (stage !== 'asking') return view;
    const { confirmed = 0, asked = 0 } =
      facts.checkCountsBySchedule.get(key) ?? {};
    return { ...view, asking: { confirmed, asked } };
  }

  private async loadScheduleListFacts({
    churchId,
    schedules,
  }: LoadScheduleListFactsInput): Promise<ScheduleListFacts> {
    const scope = {
      churchId,
      ministryIds: schedules.map(({ ministryId }) => ministryId),
      cycleIds: schedules.map(({ cycleId }) => cycleId),
    };
    const [
      checkCounts,
      lateMarkCounts,
      swapCounts,
      gapCounts,
      assignmentCounts,
      changeCounts,
    ] =
      schedules.length > 0
        ? await Promise.all([
            this.participationRepository.countScheduleChecks(scope),
            this.participationRepository.countScheduleLateMarks(scope),
            this.participationRepository.countScheduleOpenSwapRequests(scope),
            this.participationRepository.countScheduleGaps(scope),
            this.participationRepository.countScheduleAssignments(scope),
            this.scheduleChangeReader.countScheduleChangesBySchedules({
              churchId,
              schedules,
            }),
          ])
        : [[], [], [], [], [], []];
    const countEntry = (row: ScheduleCountRow): [string, number] => [
      scheduleKey(row),
      row.count,
    ];
    return {
      checkCountsBySchedule: new Map(
        checkCounts.map((row) => [scheduleKey(row), row]),
      ),
      lateMarksBySchedule: new Map(lateMarkCounts.map(countEntry)),
      swapCountBySchedule: new Map(swapCounts.map(countEntry)),
      gapCountBySchedule: new Map(gapCounts.map(countEntry)),
      assignmentCountBySchedule: new Map(assignmentCounts.map(countEntry)),
      changeCountBySchedule: new Map(changeCounts.map(countEntry)),
    };
  }
}
