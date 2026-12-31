import type { Instant } from '@lunalabs/time';
import type { ChurchModule } from '../../entities/church-module';

export interface IsDueInput {
  /** When it may apply from. */
  from: Instant;
  at: Instant;
}

export interface IsHeldByLockInput {
  state: Pick<ChurchModule, 'turningOff' | 'lockedSince' | 'lockWaiting'>;
  at: Instant;
}

export interface MayApplyInput {
  latestAt: Instant | null;
  at: Instant;
  isRunning: boolean;
}

export interface PlanRunInput {
  stored: readonly ChurchModule[];
  at: Instant;
  isRunning: boolean;
}

/** What one run of the turn-offs job writes. */
export interface RunPlan {
  applyingOffs: ChurchModule[];
  capping: ChurchModule[];
  applyingLocks: ChurchModule[];
}

export interface TurningOffOfInput {
  stored: readonly ChurchModule[];
  /** The paid Modules Billing names. */
  modules: readonly string[];
}
