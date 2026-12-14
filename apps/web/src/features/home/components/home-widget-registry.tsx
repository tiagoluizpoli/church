import { ChurchSection } from '@/features/home/components/church-section';
import { CycleBand } from '@/features/home/components/cycle-band';
import {
  CoverageWidget,
  TrendWidget,
} from '@/features/home/components/home-insights';
import { SchedulingFocus } from '@/features/home/components/leadership-section';
import { ServingActionsWidget } from '@/features/home/components/my-serving-section';
import { PriorityLine } from '@/features/home/components/priority-line';
import {
  AdminSummary,
  NotificationSummary,
} from '@/features/home/components/summary-widgets';
import type {
  WidgetDefinition,
  WidgetSpan,
} from '@/shared/components/home-widget-registry.types';

export const widgetSpanClass: Record<WidgetSpan, string> = {
  1: 'md:col-span-1',
  2: 'md:col-span-2',
  3: 'md:col-span-3',
  4: 'md:col-span-4',
  5: 'md:col-span-5',
  6: 'md:col-span-6',
  7: 'md:col-span-7',
  8: 'md:col-span-8',
  9: 'md:col-span-9',
  10: 'md:col-span-10',
  11: 'md:col-span-11',
  12: 'md:col-span-12',
};

/** To add a widget: write a component on `HomeWidget` that queries via `homeSectionQueryKey`, then add one entry here (rendered in order, grouped by `role`). */
export const homeWidgets: WidgetDefinition[] = [
  // A slim unread line first, right under the page header; the shell bell carries the same count.
  {
    id: 'notifications',
    // A serving caller reads their notifications in the serving block's "O que mudou".
    capacity: (caps) => !caps.serving,
    span: 12,
    role: 'page',
    Component: NotificationSummary,
    universal: true,
  },
  {
    id: 'serving-actions',
    capacity: (caps) => caps.serving,
    span: 12,
    role: 'serving',
    Component: ServingActionsWidget,
    cacheSection: 'serving',
  },
  // What needs the leader comes before the statistics, on every screen size.
  {
    id: 'leadership',
    capacity: (caps) => caps.leadership,
    span: 12,
    role: 'scheduling',
    Component: SchedulingFocus,
    cacheSection: 'leadership',
  },
  {
    id: 'cycle-band',
    capacity: (caps) => caps.leadership,
    role: 'scheduling',
    span: 12,
    Component: ({ capacities, ...props }) => (
      <CycleBand {...props} showCycles={capacities.church} />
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
  {
    id: 'church-priority',
    capacity: (caps) => caps.church,
    span: 12,
    role: 'church',
    Component: (props) => <PriorityLine {...props} section="church" />,
    cacheSection: 'church',
  },
  {
    id: 'admin-summary',
    capacity: (caps) => caps.church,
    span: 12,
    role: 'church',
    Component: AdminSummary,
    cacheSection: 'church',
  },
  {
    id: 'setup',
    capacity: (caps) => caps.church,
    span: 12,
    role: 'church',
    Component: ChurchSection,
    cacheSection: 'church',
  },
];
