import type { CalendarDay, Instant } from '@lunalabs/time';
import type { CourtesyPeriod } from '../../services/courtesy/courtesy.types';
import type { ModuleTrial } from './module-trial.repository';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindCourtesyFactsInput {
  churchId: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** What a Church's free months and Trials depend on, read in one statement. */
export interface CourtesyFacts {
  timeZone: string;
  /** Every Courtesy period, by start. */
  periods: CourtesyPeriod[];
  /** Its Modules' Trials, by Module. */
  trials: ModuleTrial[];
}

export interface StartCourtesyInput {
  churchId: ChurchId;
  startedAt: Instant;
  until: CalendarDay | null;
  tx: TransactionContext;
}

export interface ChangeCourtesyEndInput {
  id: string;
  until: CalendarDay | null;
  tx: TransactionContext;
}

/** A period whose ending notice is due, as the notice job reads it. */
export interface CourtesyEndingDue {
  id: string;
  churchId: ChurchId;
  timeZone: string;
  until: CalendarDay;
}

export interface ListCourtesyEndingsDueInput {
  at: Instant;
  /** How many days before its last day the notice is due. */
  noticeDays: number;
  limit: number;
  after?: string;
}

export interface MarkCourtesyNoticeSentInput {
  id: string;
  /** The end the notice tells of: a period whose end changed meanwhile isn't marked. */
  until: CalendarDay;
  at: Instant;
  tx: TransactionContext;
}

/** The Courtesy periods (spec #1554, section 4). */
export interface CourtesyRepository {
  /** The Church's time zone, Courtesy periods and Trials, in one statement. */
  findFacts(input: FindCourtesyFactsInput): Promise<CourtesyFacts>;
  start(input: StartCourtesyInput): Promise<void>;
  /** A new end clears the ending notice's mark. */
  changeEnd(input: ChangeCourtesyEndInput): Promise<void>;
  /**
   * Periods with an end not passed whose notice day has come in their
   * Church's time zone and whose notice hasn't gone out, by id after `after`.
   */
  listEndingsDue(
    input: ListCourtesyEndingsDueInput,
  ): Promise<CourtesyEndingDue[]>;
  /** True when this call marked it; false when it was marked or its end moved. */
  markNoticeSent(input: MarkCourtesyNoticeSentInput): Promise<boolean>;
}
