import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  MinistryRepository,
  ParticipationCycle,
} from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type {
  MinistrySchedulingPart,
  MinistrySchedulingSettingsRepository,
} from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** Whether the Ministry serves Volunteer Scheduling, worked out when read. */
export type MinistrySchedulingState = 'serving' | 'stopping' | 'stopped';

/** The work under way a stop waits for. */
export interface StoppingAfter {
  lastEnd: Instant;
  cycleNames: string[];
}

/** Scheduling's part of a Ministry as its settings show it. */
export interface MinistrySchedulingView {
  state: MinistrySchedulingState;
  /** Whether switching off now would mean Stopping: work is under way. */
  stopWouldWait: boolean;
  /** What a stop asked for now would wait for; null unless serving with work under way. */
  stopWouldEndAfter: StoppingAfter | null;
  /** What a Stopping Ministry waits for; null in the other states. */
  stoppingAfter: StoppingAfter | null;
  prepMinutes: number;
  wrapUpMinutes: number;
}

export interface GetMinistrySchedulingInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export interface UpdateMinistrySchedulingInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** False asks for a stop unless one was asked already; true clears it. */
  serving?: boolean;
  prepMinutes?: number;
  wrapUpMinutes?: number;
}

export interface ToMinistrySchedulingViewInput {
  part: MinistrySchedulingPart;
  underWay: ParticipationCycle[];
}

export interface MinistrySchedulingViewInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  part: MinistrySchedulingPart;
  tx: TransactionContext;
}

export interface DbMinistrySchedulingManagerDependencies {
  ministryRepository: MinistryRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  unitOfWork: UnitOfWork;
}

/** Scheduling's part of a Ministry: whether it serves, and its minutes. */
export interface IMinistrySchedulingManager {
  /** `NotFoundError` outside the Church. */
  getMinistryScheduling(
    input: GetMinistrySchedulingInput,
  ): Promise<MinistrySchedulingView>;
  /**
   * Saves the given values, then answers as `getMinistryScheduling`.
   * `MinistryNotServingError` for minutes of a stopped Ministry that stays so.
   */
  updateMinistryScheduling(
    input: UpdateMinistrySchedulingInput,
  ): Promise<MinistrySchedulingView>;
}
