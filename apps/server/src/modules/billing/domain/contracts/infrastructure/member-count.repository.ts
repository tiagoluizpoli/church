import type { CalendarDay, Instant } from '@lunalabs/time';
import type { CourtesyPeriod } from '../../services/courtesy/courtesy.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface CountMembersInput {
  churchId: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface FindHighestCountInput extends CountMembersInput {
  /** The month's 1st, in the Church's time zone. */
  month: CalendarDay;
}

/** What the count job needs to know to decide whether a Church is due. */
export interface ChurchCountState {
  churchId: ChurchId;
  timeZone: string;
  /** The Church's latest count row, of whichever month; null before its first count. */
  lastCount: { month: CalendarDay; countedAt: Instant } | null;
  /** When its newest `member` row was created; null with none. */
  newestMemberAt: Instant | null;
  /** Its Courtesy periods, by start (spec #1554). */
  courtesyPeriods: CourtesyPeriod[];
}

export interface ListCountStatesInput {
  limit: number;
  /** The last Church of the previous batch; omitted for the first. */
  after?: ChurchId;
}

export interface SaveCountInput {
  churchId: ChurchId;
  month: CalendarDay;
  count: number;
  countedAt: Instant;
  tx: TransactionContext;
}

/** The month's count row after a count. */
export interface SavedCount {
  /** The month's highest so far, this count included. */
  highestCount: number;
  /** The Member Range notices already recorded this month, by key. */
  rangeNoticesSent: string[];
}

export interface MarkRangeNoticeSentInput {
  churchId: ChurchId;
  month: CalendarDay;
  /** The notice's key, such as `approaching:1`. */
  key: string;
  tx: TransactionContext;
}

/** A Church's member count, the Member Range's measure. */
export interface MemberCountRepository {
  /** Every `member` row of the Church, the Owner and Admins included, now. */
  countLive(input: CountMembersInput): Promise<number>;
  /** The month's highest count so far; null when the month has no count yet. */
  findHighest(input: FindHighestCountInput): Promise<number | null>;
  /** Every Church in id order, a batch at a time. */
  listCountStates(input: ListCountStatesInput): Promise<ChurchCountState[]>;
  /** Records a count: the month's highest only goes up. */
  saveCount(input: SaveCountInput): Promise<SavedCount>;
  /**
   * Records a Member Range notice on the month's row unless it is there:
   * true for the one call that recorded it, false for every other.
   */
  markRangeNoticeSent(input: MarkRangeNoticeSentInput): Promise<boolean>;
}
