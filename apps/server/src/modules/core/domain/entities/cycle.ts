import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import {
  type CalendarDay,
  compareCalendarDays,
  type Instant,
  now,
  toDate,
  today,
} from '@lunalabs/time';
import type { ChurchId } from '../branded-ids/church-id';
import type { CycleId } from '../branded-ids/cycle-id';
import { IllegalStateTransitionError } from '../errors/illegal-state-transition';
import { InvalidDateRangeError } from '../errors/invalid-date-range';

export const CYCLE_STATE_OPTIONS = ['draft', 'open', 'past'] as const;
export type CycleState = (typeof CYCLE_STATE_OPTIONS)[number];

export interface CycleProps {
  churchId: ChurchId;
  name: string;
  startDate: CalendarDay;
  endDate: CalendarDay;
  state: CycleState;
  /** Whether Open ever succeeded; `past` alone also covers expired drafts. */
  hasBeenOpened: boolean;
}

export interface CycleInput {
  props: Omit<LooseProps<CycleProps>, 'state' | 'hasBeenOpened'> &
    Partial<Pick<LooseProps<CycleProps>, 'state' | 'hasBeenOpened'>>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CycleContainsDateInput {
  instant: Instant;
  timeZone: string;
}

export class Cycle extends Entity<CycleProps, CycleId> {
  constructor({ props, id, createdAt, updatedAt }: CycleInput) {
    const normalizedProps = {
      ...props,
      state: props.state ?? 'draft',
      hasBeenOpened: props.hasBeenOpened ?? false,
    } as CycleProps;

    if (
      compareCalendarDays({
        left: normalizedProps.startDate,
        right: normalizedProps.endDate,
      }) > 0
    ) {
      throw new InvalidDateRangeError();
    }

    super({ props: normalizedProps, id: id as CycleId, createdAt, updatedAt });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get name(): string {
    return this._props.name;
  }

  get startDate(): CalendarDay {
    return this._props.startDate;
  }

  get endDate(): CalendarDay {
    return this._props.endDate;
  }

  get state(): CycleState {
    return this._props.state;
  }

  get hasBeenOpened(): boolean {
    return this._props.hasBeenOpened;
  }

  open(): void {
    if (this.state !== 'draft') {
      throw new IllegalStateTransitionError({ from: this.state, to: 'open' });
    }

    this._props.state = 'open';
    this._props.hasBeenOpened = true;
    this._updatedAt = toDate({ instant: now() });
  }

  markPast(): void {
    if (this.state === 'past') {
      throw new IllegalStateTransitionError({ from: this.state, to: 'past' });
    }

    this._props.state = 'past';
    this._updatedAt = toDate({ instant: now() });
  }

  containsDate({ instant, timeZone }: CycleContainsDateInput): boolean {
    const day = today({ instant, timeZone });
    return (
      compareCalendarDays({ left: day, right: this.startDate }) >= 0 &&
      compareCalendarDays({ left: day, right: this.endDate }) <= 0
    );
  }
}

/** The list's period: Draft and Open Cycles, or Past ones. */
export type CyclePeriod = 'current' | 'past';

/** How many of the Church's Cycles sit in each state, whatever the list filter. */
export type CycleStateCounts = Record<CycleState, number>;

export interface CycleList {
  cycles: Cycle[];
  counts: CycleStateCounts;
  /** Each listed Cycle's Events that are not cancelled, by Cycle id. */
  eventCounts: Record<string, number>;
  /** Past Cycles matching the name and day filters, whatever the state filter. */
  pastMatching: number;
  /** The Open Cycle running on the Church's today, if any. */
  currentCycleId: string | null;
  next: NextCycleSuggestion;
}

/**
 * The month the Church plans next: from the day after its latest Cycle (never
 * before this month) to the end of that month. Due when it starts this month
 * or next, so the admin is prompted to create it.
 */
export interface NextCycleSuggestion {
  startDate: CalendarDay;
  endDate: CalendarDay;
  isDue: boolean;
}

/** Home's anchors: the running Open Cycle and the earliest not-yet-started one. */
export interface CycleAnchors {
  current: Cycle | null;
  next: Cycle | null;
}
