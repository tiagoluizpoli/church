import type { ComponentType } from 'react';
import { CycleBand } from '@/features/scheduling/components/home/cycle-band';
import {
  CoverageWidget,
  TrendWidget,
} from '@/features/scheduling/components/home/home-insights';
import type {
  WidgetDefinition,
  WidgetProps,
} from '@/shared/components/home-widget-registry.types';

/** The serving and leadership blocks, which the route builds around Core's priority line. */
interface SchedulingHomeWidgetsInput {
  ServingActions: ComponentType<WidgetProps>;
  Leadership: ComponentType<WidgetProps>;
}

/** Scheduling's Home widgets, in order: the serving block, then what needs the leader before the statistics. */
export function schedulingHomeWidgets({
  ServingActions,
  Leadership,
}: SchedulingHomeWidgetsInput): WidgetDefinition[] {
  return [
    {
      id: 'serving-actions',
      capacity: (caps) => caps.serving,
      span: 12,
      role: 'serving',
      Component: ServingActions,
      cacheSection: 'serving',
    },
    // What needs the leader comes before the statistics, on every screen size.
    {
      id: 'leadership',
      capacity: (caps) => caps.leadership,
      span: 12,
      role: 'scheduling',
      Component: Leadership,
      cacheSection: 'leadership',
    },
    {
      id: 'cycle-band',
      capacity: (caps) => caps.leadership,
      role: 'scheduling',
      span: 12,
      Component: ({ capacities, ...props }) => (
        <CycleBand {...props} showCycles={capacities.cycles} />
      ),
      cacheSection: 'leadership',
    },
    {
      id: 'coverage',
      capacity: (caps) => caps.leadership,
      role: 'scheduling',
      span: 7,
      Component: CoverageWidget,
      cacheSection: 'leadership',
    },
    {
      id: 'trend',
      capacity: (caps) => caps.leadership,
      role: 'scheduling',
      span: 5,
      Component: TrendWidget,
      cacheSection: 'leadership',
    },
  ];
}
