import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import { compareInstants, type Instant, now, toDate } from '@lunalabs/time';
import type { MinistryParticipationId } from '../branded-ids/ministry-participation-id';
import type { ShiftId } from '../branded-ids/shift-id';
import { ShiftOutOfBoundsError } from '../errors/shift-out-of-bounds';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { InvalidTimeRangeError } from '@/modules/core/domain/errors/invalid-time-range';

export interface ShiftProps {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
  startTime: Instant;
  endTime: Instant;
  label?: string;
}

export interface ShiftEventTimeBlockBounds {
  startTime: Instant;
  endTime: Instant;
}

export interface ShiftInput {
  props: LooseProps<ShiftProps>;
  /** When provided (creation path), the shift must lie entirely within these bounds. */
  eventTimeBlockBounds?: ShiftEventTimeBlockBounds;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ShiftUpdateBoundsInput {
  startTime: Instant;
  endTime: Instant;
  eventTimeBlockBounds: ShiftEventTimeBlockBounds;
}

export interface ShiftOverlapInput {
  other: Shift;
}

export interface ShiftStartedInput {
  now: Instant;
}

export class Shift extends Entity<ShiftProps, ShiftId> {
  // Epoch ms of the bounds, parsed once: the proposal compares them millions of times (#1487).
  #startMs: number;
  #endMs: number;

  constructor({
    props,
    eventTimeBlockBounds,
    id,
    createdAt,
    updatedAt,
  }: ShiftInput) {
    assertShiftWithinBounds({
      startTime: props.startTime as Instant,
      endTime: props.endTime as Instant,
      eventTimeBlockBounds,
    });

    super({
      props: props as ShiftProps,
      id: id as ShiftId,
      createdAt,
      updatedAt,
    });
    this.#startMs = epochMsOf(this._props.startTime);
    this.#endMs = epochMsOf(this._props.endTime);
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get participationId(): MinistryParticipationId {
    return this._props.participationId;
  }

  get eventTimeBlockId(): EventTimeBlockId {
    return this._props.eventTimeBlockId;
  }

  get startTime(): Instant {
    return this._props.startTime;
  }

  get endTime(): Instant {
    return this._props.endTime;
  }

  get label(): string | undefined {
    return this._props.label;
  }

  /** True when the two share time; back-to-back Shifts do not overlap. */
  overlaps({ other }: ShiftOverlapInput): boolean {
    return this.#startMs < other.#endMs && this.#endMs > other.#startMs;
  }

  /** From its start on, a Shift's Assignments are fixed. */
  hasStarted({ now }: ShiftStartedInput): boolean {
    return this.#startMs <= nowMsOf(now);
  }

  updateBounds({
    startTime,
    endTime,
    eventTimeBlockBounds,
  }: ShiftUpdateBoundsInput): void {
    assertShiftWithinBounds({ startTime, endTime, eventTimeBlockBounds });
    this._props.startTime = startTime;
    this._props.endTime = endTime;
    this.#startMs = epochMsOf(startTime);
    this.#endMs = epochMsOf(endTime);
    this._updatedAt = toDate({ instant: now() });
  }

  updateLabel(label: string | undefined): void {
    this._props.label = label;
    this._updatedAt = toDate({ instant: now() });
  }
}

function epochMsOf(instant: Instant): number {
  return toDate({ instant }).getTime();
}

// The last `now` parsed: a caller checks many Shifts against the same one (#1487).
let lastNow: Instant | undefined;
let lastNowMs = Number.NaN;

function nowMsOf(now: Instant): number {
  if (now !== lastNow) {
    lastNow = now;
    lastNowMs = epochMsOf(now);
  }
  return lastNowMs;
}

interface AssertShiftWithinBoundsInput {
  startTime: Instant;
  endTime: Instant;
  eventTimeBlockBounds?: ShiftEventTimeBlockBounds;
}

function assertShiftWithinBounds({
  startTime,
  endTime,
  eventTimeBlockBounds,
}: AssertShiftWithinBoundsInput): void {
  if (compareInstants({ left: startTime, right: endTime }) >= 0) {
    throw new InvalidTimeRangeError();
  }

  if (!eventTimeBlockBounds) {
    return;
  }

  if (
    compareInstants({
      left: startTime,
      right: eventTimeBlockBounds.startTime,
    }) < 0 ||
    compareInstants({ left: endTime, right: eventTimeBlockBounds.endTime }) > 0
  ) {
    throw new ShiftOutOfBoundsError();
  }
}
