import type { Instant } from '@lunalabs/time';
import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { Shift } from '../../entities/shift';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';

export interface EqualNSplitStrategy {
  kind: 'equal-n';
  n: number;
}

export interface ManualSplitSpan {
  startTime: Instant;
  endTime: Instant;
  label?: string;
}

export interface ManualSplitStrategy {
  kind: 'manual';
  spans: ManualSplitSpan[];
}

export type ShiftSplitStrategy = EqualNSplitStrategy | ManualSplitStrategy;

export interface SplitTargetEventTimeBlock {
  id: EventTimeBlockId;
  startTime: Instant;
  endTime: Instant;
}

export interface SplitShiftsInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlock: SplitTargetEventTimeBlock;
  strategy: ShiftSplitStrategy;
}

export interface EqualSpan {
  startTime: Instant;
  endTime: Instant;
}

export interface ComputeEqualSpansInput {
  startTime: Instant;
  endTime: Instant;
  n: number;
}

export interface NormalizeManualSpansInput {
  spans: ManualSplitSpan[];
}

export interface IShiftSplitter {
  split(input: SplitShiftsInput): Shift[];
}
