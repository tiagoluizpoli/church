import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** A paid Module's Trial and charging, in the Church's days. */
export interface ModuleTrial {
  module: string;
  startedAt: Instant;
  lastDay: CalendarDay;
  chargeableFrom: CalendarDay;
}

export interface ListModuleTrialsInput {
  churchId: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface StartModuleTrialInput extends ModuleTrial {
  churchId: ChurchId;
  tx: TransactionContext;
}

export interface SaveChargeableFromInput {
  churchId: ChurchId;
  module: string;
  chargeableFrom: CalendarDay;
  tx: TransactionContext;
}

/** One row per Church and Module, never started again. */
export interface ModuleTrialRepository {
  list(input: ListModuleTrialsInput): Promise<ModuleTrial[]>;
  /** Writes the Trial unless the Church already has one for the Module. */
  startIfAbsent(input: StartModuleTrialInput): Promise<void>;
  saveChargeableFrom(input: SaveChargeableFromInput): Promise<void>;
}
