import type { CalendarDay, TimeOfDay } from '@lunalabs/time';
import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { Assignment } from '../../entities/assignment';
import type { MinistryParticipation } from '../../entities/ministry-participation';
import type { Shift } from '../../entities/shift';
import type { ShiftRequirement } from '../../entities/shift-requirement';
import type { UnavailableShift } from '../../entities/unavailable-shift';
import type { UsualSetupHeadcount } from '../../entities/usual-setup';
import type {
  IShiftSplitter,
  ShiftSplitStrategy,
} from '../../services/scheduling/shift-splitter.types';
import type {
  IParticipationReader,
  StaffedEventTimeBlock,
} from './participation-reader';
import type { IUsualSetupStaffingSeeder } from './usual-setup-staffing-seeder';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import type { ActuallyServesRepository } from '@/modules/core/domain/contracts/infrastructure/actually-serves.repository';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { EventTimeBlockRepository } from '@/modules/core/domain/contracts/infrastructure/event-time-block.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { Cycle } from '@/modules/core/domain/entities/cycle';
import type {
  Event,
  EventWithEventTimeBlocks,
} from '@/modules/core/domain/entities/event';
import type { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export const TIME_WINDOW_MODE_OPTIONS = ['starts', 'ends', 'within'] as const;

export type TimeWindowMode = (typeof TIME_WINDOW_MODE_OPTIONS)[number];

/** Church-local wall-clock window; an omitted bound leaves that side open. */
export interface CycleTimeWindow {
  mode: TimeWindowMode;
  start?: TimeOfDay;
  end?: TimeOfDay;
}

export interface CycleParticipationFilters {
  /** Church-local day the block starts on. */
  day?: CalendarDay;
  /** Case-insensitive match on the block label or Event title. */
  q?: string;
  timeWindow?: CycleTimeWindow;
  /** Only served blocks with a Shift that has no headcount. */
  needsAttention?: boolean;
}

export interface GetCycleParticipationInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
  filters?: CycleParticipationFilters;
}

export interface ParticipationRequirementView {
  requirement: ShiftRequirement;
  /** Active Assignments on this requirement; cancelled ones are excluded. */
  assignedCount: number;
}

/** What the prepare guards and flags read, always per Shift. */
export interface ParticipationShiftView {
  shift: Shift;
  requirements: ParticipationRequirementView[];
  unavailableMarkCount: number;
  /** Active Assignments on the Shift; cancelled ones are excluded. */
  assignmentCount: number;
  /** The Shift has no ShiftRequirement. */
  flagged: boolean;
}

export interface ParticipationEventTimeBlockView extends StaffedEventTimeBlock {
  included: boolean;
  /** The block or its Event was cancelled: it asks for nobody. */
  cancelled: boolean;
  /**
   * Of the volunteers asked, those who confirmed and marked no Shift of this
   * block unavailable, against the block's busiest Shift headcount (null while
   * a Shift has no headcount or the block has no Shift).
   */
  answerCoverage: { available: number; needed: number | null };
  shifts: ParticipationShiftView[];
  requirements: ParticipationRequirementView[];
  /** A Shift was created after availability was requested, so earlier answers do not cover it. */
  shiftsChangedAfterAsk: boolean;
}

export interface ParticipationEventView {
  participation: MinistryParticipation;
  event: Event;
  /** Generated from an EventTemplate; false for a one-off Event. */
  generatedFromTemplate: boolean;
  eventTimeBlocks: ParticipationEventTimeBlockView[];
}

export interface CycleParticipationView {
  /** Matching blocks only, ordered by block start then id. */
  events: ParticipationEventView[];
  /** Church-local days with a block, over the unfiltered cycle. */
  dayMarkers: CalendarDay[];
  /** Counts over the unfiltered cycle. */
  totals: { blocks: number; needsAttention: number };
}

/** The complete desired state of one EventTimeBlock for one MinistryParticipation. */
export interface SavePreparationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
  serves: boolean;
  /** Serving with neither this nor `headcounts` opts a block with no Shifts in. */
  shiftSplit?: ShiftSplitStrategy;
  /** `shiftIndex` points into the submitted split; a zero count is an omission. */
  headcounts?: UsualSetupHeadcount[];
}

export interface EnsurePreparationEditableInput {
  cycle: Cycle;
  timeZone: string;
}

export interface PreparationTarget {
  churchId: ChurchId;
  participation: MinistryParticipation;
  eventTimeBlock: EventTimeBlock;
  tx: TransactionContext;
}

export interface OptInPreparationInput extends PreparationTarget {
  timeZone: string;
}

export interface DiscardPreparationInput extends PreparationTarget {
  existingShifts: Shift[];
}

export interface ApplyPreparationGraphInput extends PreparationTarget {
  existingShifts: Shift[];
  shiftSplit?: ShiftSplitStrategy;
  headcounts: UsualSetupHeadcount[];
}

export interface ApplyShiftChangeInput extends PreparationTarget {
  updateLabels: boolean;
  desiredShifts: Shift[];
  change: ShiftChange;
}

export interface ReconcileRequirementsInput extends PreparationTarget {
  current: ShiftRequirement[];
  desired: DesiredRequirement[];
}

export interface LoadShiftResponsesInput {
  churchId: ChurchId;
  participationId: MinistryParticipation['id'];
  tx?: TransactionContext;
}

export interface RequirementPlace {
  shiftId: Shift['id'] | undefined;
  sectorId: SectorId;
  roleId: RoleId;
}

export interface DesiredRequirement extends RequirementPlace {
  shiftId: Shift['id'];
  peopleNeeded: number;
}

export interface EventParticipation {
  eventGroup: EventWithEventTimeBlocks;
  participation: MinistryParticipation;
}

export interface LoadEventViewsInput {
  churchId: ChurchId;
  /** Read together: five statements however many Events. */
  entries: EventParticipation[];
  /** Every Ministry's on the entries' blocks. */
  blockRequirements: ShiftRequirement[];
  availabilityRequestedAt: Date | null;
  /** Volunteers who confirmed their answers to this Cycle's Ask. */
  confirmedVolunteerIds: Set<string>;
  tx: TransactionContext;
}

export interface LoadConfirmedVolunteerIdsInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
  tx: TransactionContext;
}

export interface LoadPreparationViewInput extends PreparationTarget {
  event: Event;
  blockRequirements: ShiftRequirement[];
}

export interface ResolveParticipationEventTimeBlockInput {
  churchId: GetCycleParticipationInput['churchId'];
  participation: MinistryParticipation;
  eventTimeBlockId: EventTimeBlockId;
  tx?: TransactionContext;
}

export interface BuildEventViewInput {
  eventGroup: EventWithEventTimeBlocks;
  blockRequirements: ShiftRequirement[];
  participation: MinistryParticipation;
  includedEventTimeBlockIds: Set<string>;
  shifts: Shift[];
  requirements: ShiftRequirement[];
  marks: UnavailableShift[];
  assignments: Assignment[];
  availabilityRequestedAt: Date | null;
  confirmedVolunteerIds: Set<string>;
}

export interface DiffShiftsInput {
  existingShifts: Shift[];
  desiredShifts: Shift[];
}

export interface ShiftChange {
  /** The desired Shifts in order, an existing Shift wherever its span survives. */
  shifts: Shift[];
  added: Shift[];
  removed: Shift[];
}

export interface ShiftResponses {
  markCountByShift: Map<string, number>;
  assignmentCountByShift: Map<string, number>;
  assignedCountByRequirement: Map<string, number>;
}

export interface CountShiftResponsesInput {
  marks: UnavailableShift[];
  assignments: Assignment[];
}

export interface AssertNoShiftResponsesInput {
  shifts: Shift[];
  responses: ShiftResponses;
}

export interface AssertHeadcountFloorsInput {
  current: ShiftRequirement[];
  desired: DesiredRequirement[];
  responses: ShiftResponses;
}

export interface CountByInput {
  keys: string[];
}

export interface GroupByInput<Item> {
  items: Item[];
  keyOf: (item: Item) => string;
}

export interface AssertMayServeInput {
  churchId: ChurchId;
  participation: MinistryParticipation;
  tx: TransactionContext;
}

export interface DbPrepareManagerDependencies {
  assignmentRepository: AssignmentRepository;
  churchRepository: ChurchRepository;
  cycleRepository: CycleRepository;
  eventRepository: PlanningEventRepository;
  eventTimeBlockRepository: EventTimeBlockRepository;
  ministryRepository: MinistryRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  participationRepository: MinistryParticipationRepository;
  actuallyServesRepository: ActuallyServesRepository;
  shiftRepository: ShiftRepository;
  staffingSeeder: IUsualSetupStaffingSeeder;
  unavailableShiftRepository: UnavailableShiftRepository;
  unitOfWork: UnitOfWork;
  participationReader: IParticipationReader;
  shiftSplitter: IShiftSplitter;
}

export interface IPrepareManager {
  getCycleParticipation(
    input: GetCycleParticipationInput,
  ): Promise<CycleParticipationView>;
  /** Applies one block's desired state atomically, leaving other blocks untouched. */
  savePreparation(
    input: SavePreparationInput,
  ): Promise<ParticipationEventTimeBlockView>;
}
