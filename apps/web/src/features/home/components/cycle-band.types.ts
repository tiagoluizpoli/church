import type { CalendarDay } from '@lunalabs/time';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import type { GetCycleAnchors200 } from '@/infrastructure/api/churchAPI.schemas';

export interface CycleBandProps extends HomeSectionProps {
  scope: string;
  /** Cycle anchors are a ChurchAdmin read; a leader sees the stages only. */
  showCycles: boolean;
}

export type Anchor = NonNullable<GetCycleAnchors200['current']>;

export interface CycleTimelineProps {
  current: Anchor | null;
  next: Anchor | null;
  churchDay: CalendarDay;
}

export interface SpanInput {
  start: CalendarDay;
  end: CalendarDay;
}

export interface CycleLabelProps {
  cycle: Anchor;
  prefix: string;
  detail: string;
  alignEnd?: boolean;
}
