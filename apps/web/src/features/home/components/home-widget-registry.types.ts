import type { ComponentType } from 'react';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import type { HomeCapacities } from '@/features/home/hooks/use-home-capacities';
import type { HomeSection } from '@/features/home/lib/home-query-keys';
import type { HomeRole } from '@/features/home/lib/priority.types';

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
