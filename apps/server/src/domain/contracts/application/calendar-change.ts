import type { DomainError } from '@lunalabs/building-blocks';
import type { ChurchId, CycleId, MinistryId } from '../../branded-ids';
import type { EventWithEventTimeBlocks } from '../../entities/event';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';

export interface CycleSendInput {
  churchId: ChurchId;
  cycleId: CycleId;
  /** The Draft Events Send schedules, with every block. */
  draftEvents: EventWithEventTimeBlocks[];
  timeZone: string;
  tx: TransactionContext;
}

/**
 * The calendar change extension point (ADR-0022, spec #1541): Core changes
 * Cycles, Events and blocks and asks each Module that keeps data about them.
 * Integrity: it applies whatever the Module's state. Every part runs in the
 * caller's transaction, after the caller's locks, where the caller does that
 * work; a throw rolls the whole change back.
 */
export interface ICalendarChange {
  /** Before Send writes anything: the refusal to throw, or undefined. */
  guardSend(input: CycleSendInput): Promise<DomainError | undefined>;
  /** The Send summary (read only): the Ministries this Module would pre-fill. */
  previewSend(input: CycleSendInput): Promise<MinistryId[]>;
  /** Send, after Core opened the Cycle and copied the usual serves. */
  applySend(input: CycleSendInput): Promise<void>;
}
