import type { CalendarDay } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { CycleId } from '../../branded-ids/cycle-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type {
  Cycle,
  CycleAnchors,
  CycleList,
  CyclePeriod,
  CycleState,
} from '../../entities/cycle';
import type { EventWithEventTimeBlocks } from '../../entities/event';
import type { ICalendarChange } from '@/modules/core/domain/contracts/application/calendar-change';
import type { IServedModule } from '@/modules/core/domain/contracts/application/served-module';
import type { ActuallyServesRepository } from '@/modules/core/domain/contracts/infrastructure/actually-serves.repository';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface CreateCycleManagerInput {
  churchId: ChurchId;
  name: string;
  startDate: Date;
  endDate: Date;
}

export interface ListCyclesManagerInput {
  churchId: ChurchId;
  state?: CycleState;
  period?: CyclePeriod;
  search?: string;
  from?: Date;
  to?: Date;
}

export interface GetCycleAnchorsManagerInput {
  churchId: ChurchId;
}

export interface GetCycleManagerInput {
  churchId: ChurchId;
  cycleId: CycleId;
}

export interface OpenCycleManagerInput {
  churchId: ChurchId;
  cycleId: CycleId;
}

export interface GetOpenSummaryManagerInput {
  churchId: ChurchId;
  cycleId: CycleId;
}

/** Advisory Open confirmation facts; Open rechecks everything itself. */
export interface CycleOpenSummary {
  eventCount: number;
  /** Distinct Ministries the calendar change answers would pre-fill. */
  prefilledMinistryCount: number;
}

export interface UpdateCycleManagerInput {
  churchId: ChurchId;
  cycleId: CycleId;
  name: string;
  startDate: Date;
  endDate: Date;
}

export interface DeleteCycleManagerInput {
  churchId: ChurchId;
  cycleId: CycleId;
}

/** What is still planned: cancelled Events and EventTimeBlocks left out. */
export interface CyclePlannedCounts {
  eventCount: number;
  eventTimeBlockCount: number;
}

export interface CycleDetails {
  cycle: Cycle;
  events: EventWithEventTimeBlocks[];
  counts: CyclePlannedCounts;
}

export interface ICycleManager {
  createCycle(input: CreateCycleManagerInput): Promise<Cycle>;
  listCycles(input: ListCyclesManagerInput): Promise<CycleList>;
  /** The current and next Cycle for the Church's today. */
  getCycleAnchors(input: GetCycleAnchorsManagerInput): Promise<CycleAnchors>;
  getCycle(input: GetCycleManagerInput): Promise<CycleDetails>;
  getOpenSummary(input: GetOpenSummaryManagerInput): Promise<CycleOpenSummary>;
  openCycle(input: OpenCycleManagerInput): Promise<void>;
  updateCycle(input: UpdateCycleManagerInput): Promise<Cycle>;
  deleteCycle(input: DeleteCycleManagerInput): Promise<void>;
}

export interface SuggestNextCycleInput {
  latestEnd: CalendarDay | null;
  churchToday: CalendarDay;
}

export interface EnsureResolvedCycleInput {
  cycle: Cycle;
  churchTimeZone: string;
  /** A write's open transaction, so its rollback undoes the Past flip. */
  tx?: TransactionContext;
}

export interface LoadOpenableCycleInput {
  churchId: ChurchId;
  cycleId: CycleId;
  timeZone: string;
  tx: TransactionContext;
}

export interface OpenableCycle {
  cycle: Cycle;
  draftEvents: EventWithEventTimeBlocks[];
}

export interface DbCycleManagerDependencies {
  cycleRepository: CycleRepository;
  eventRepository: PlanningEventRepository;
  churchRepository: ChurchRepository;
  unitOfWork: UnitOfWork;
  actuallyServesRepository: ActuallyServesRepository;
  /** Each Module's answer to a calendar change, asked in this order. */
  calendarChanges: ICalendarChange[];
  /** Every Module Ministries serve: Open copies only what one lists as serving. */
  servedModules: IServedModule[];
}

export interface ListServingAtOpenInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  tx: TransactionContext;
}
