import type { CalendarDay, Instant } from '@lunalabs/time';
import type { CourtesyPeriod } from '../../services/courtesy/courtesy.types';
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

/** A Trial whose Module is on, as the Trial-ending notices read it. */
export interface TrialNoticeState {
  churchId: ChurchId;
  module: string;
  timeZone: string;
  lastDay: CalendarDay;
  /** The day it costs money from, for the price it becomes. */
  chargeableFrom: CalendarDay;
  /** The notices already sent, by the days before the last day they warn of. */
  noticeDaysSent: number[];
  /** Its Courtesy periods, by start (spec #1554). */
  courtesyPeriods: CourtesyPeriod[];
}

/** A Trial by its key, for reading on after it. */
export interface ModuleTrialKey {
  churchId: ChurchId;
  module: string;
}

export interface ListTrialNoticeStatesInput {
  /** The earliest and latest last day to read, inclusive. */
  lastDayFrom: CalendarDay;
  lastDayTo: CalendarDay;
  limit: number;
  /** The last Trial of the previous batch; omitted for the first. */
  after?: ModuleTrialKey;
}

export interface MarkTrialNoticeSentInput extends ModuleTrialKey {
  /** The notice, by the days before the last day it warns of. */
  daysBefore: number;
  tx: TransactionContext;
}

/** One row per Church and Module, never started again. */
export interface ModuleTrialRepository {
  list(input: ListModuleTrialsInput): Promise<ModuleTrial[]>;
  /** The Trials ending in these days whose Module is on and not locked, by key. */
  listNoticeStates(
    input: ListTrialNoticeStatesInput,
  ): Promise<TrialNoticeState[]>;
  /**
   * Records the notice as sent while the Module is on and it wasn't yet:
   * true for the one call that recorded it, false for every other.
   */
  markNoticeSent(input: MarkTrialNoticeSentInput): Promise<boolean>;
  /** Writes the Trial unless the Church already has one for the Module. */
  startIfAbsent(input: StartModuleTrialInput): Promise<void>;
  saveChargeableFrom(input: SaveChargeableFromInput): Promise<void>;
}
