import type { ComponentType } from 'react';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import type { HomeCapacities } from '@/shared/hooks/use-home-capacities.types';
import type { HomeSection } from '@/shared/utils/home-query-keys.types';

/** The part of Home an Priority belongs to: the caller's own serving, leading schedules, or running the Church. */
export type HomeRole = 'serving' | 'scheduling' | 'church';

export interface WidgetProps extends HomeSectionProps {
  scope: string;
  capacities: HomeCapacities;
}

export type WidgetSpan = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export interface WidgetBase {
  id: string;
  capacity: (caps: HomeCapacities) => boolean;
  span: WidgetSpan;
  /** The Home section it sits in; `page` is above the sections, for what is about the caller in every role. */
  role: HomeRole | 'page';
  Component: ComponentType<WidgetProps>;
}

/** A capacity-gated widget names the section its reads are cached under, so losing the capacity clears them. */
export type WidgetDefinition = WidgetBase &
  (
    | { cacheSection: HomeSection; universal?: never }
    | { universal: true; cacheSection?: never }
  );
