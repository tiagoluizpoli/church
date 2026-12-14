import { ChurchSection } from '@/features/home/components/church-section';
import { PriorityLine } from '@/features/home/components/priority-line';
import { RecentUpdatesWidget } from '@/features/home/components/recent-updates';
import {
  AdminSummary,
  NotificationSummary,
} from '@/features/home/components/summary-widgets';
import { useChurchPriority } from '@/features/home/hooks/use-church-priority';
import { useSectionPriority } from '@/features/home/hooks/use-priority';
import { CycleBand } from '@/features/scheduling/components/home/cycle-band';
import {
  CoverageWidget,
  TrendWidget,
} from '@/features/scheduling/components/home/home-insights';
import { SchedulingFocus } from '@/features/scheduling/components/home/leadership-section';
import { ServingActionsWidget } from '@/features/scheduling/components/home/my-serving-section';
import {
  useLeadershipPriority,
  useServingPriority,
} from '@/features/scheduling/hooks/use-home-priority';
import type { PrioritySource } from '@/shared/components/home-priority.types';
import type {
  WidgetDefinition,
  WidgetProps,
} from '@/shared/components/home-widget-registry.types';

/** Every Module's priority candidate sources; Core's priority line shows the lowest rank. */
export const homePrioritySources: PrioritySource[] = [
  useServingPriority,
  useChurchPriority,
  useLeadershipPriority,
];

/** Scheduling's serving block, with Core's "O que mudou" and the caller's own request when it is Home's priority. */
function ServingActions({ capacities, scope, ...props }: WidgetProps) {
  const priority = useSectionPriority({
    ...props,
    capacities,
    sources: homePrioritySources,
    section: 'serving',
  });
  return (
    <ServingActionsWidget
      {...props}
      priority={priority}
      updates={<RecentUpdatesWidget {...props} />}
    />
  );
}

/** Scheduling's leadership block, with Core's priority line when the priority is the leader's. */
function Leadership({ capacities, ...props }: WidgetProps) {
  const priority = useSectionPriority({
    ...props,
    capacities,
    sources: homePrioritySources,
    section: 'scheduling',
  });
  return <SchedulingFocus {...props} priority={priority?.display} />;
}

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
    Component: (props) => (
      <PriorityLine {...props} sources={homePrioritySources} section="church" />
    ),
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
