import type { DomainError } from '@lunalabs/building-blocks';
import type { ChurchId, CycleId, MinistryId, UserId } from '../../branded-ids';
import type { Church } from '../../entities/church';
import type { Cycle } from '../../entities/cycle';
import type { Event, EventWithEventTimeBlocks } from '../../entities/event';
import type { EventTimeBlock } from '../../entities/event-time-block';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';

export interface CycleSendInput {
  churchId: ChurchId;
  cycleId: CycleId;
  /** The Draft Events Send schedules, with every block. */
  draftEvents: EventWithEventTimeBlocks[];
  timeZone: string;
  tx: TransactionContext;
}

export interface EventAddedInput {
  churchId: ChurchId;
  church: Church;
  cycle: Cycle;
  /** Written with its blocks, or before them when templates are applied. */
  event: Event;
  /** Who added it by hand; absent when templates are applied to a Draft. */
  actingUserId?: UserId;
  tx: TransactionContext;
}

export interface EventTimeBlockAddedInput {
  churchId: ChurchId;
  /** Added on its own to a Draft Event, or by an edit after Send. */
  eventTimeBlock: EventTimeBlock;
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
  /** An Event was created by hand or by applying templates. */
  applyEventAdded(input: EventAddedInput): Promise<void>;
  /** A block was added to an existing Event. */
  applyEventTimeBlockAdded(input: EventTimeBlockAddedInput): Promise<void>;
}
