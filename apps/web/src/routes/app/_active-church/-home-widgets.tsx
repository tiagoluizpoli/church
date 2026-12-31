import { ChurchSection } from '@/features/core/home/components/church-section';
import { OwnershipTransferLine } from '@/features/core/home/components/ownership-transfer-line';
import { PriorityLine } from '@/features/core/home/components/priority-line';
import { AdminSummary } from '@/features/core/home/components/summary-widgets';
import { useChurchPriority } from '@/features/core/home/hooks/use-church-priority';
import {
  usePriority,
  useSectionPriority,
} from '@/features/core/home/hooks/use-priority';
import { NotificationSummary } from '@/features/core/notifications/components/notification-summary';
import { RecentUpdatesWidget } from '@/features/core/notifications/components/recent-updates';
import { useUnreadNotifications } from '@/features/core/notifications/hooks/use-unread-notifications';
import { schedulingHomeWidgets } from '@/features/scheduling/components/home/home-widgets';
import { SchedulingFocus } from '@/features/scheduling/components/home/leadership-section';
import {
  ServingActionsWidget,
  usePendingChecks,
  useVolunteerDashboard,
} from '@/features/scheduling/components/home/my-serving-section';
import {
  useLeadershipPriority,
  useServingPriority,
} from '@/features/scheduling/hooks/use-home-priority';
import type { PrioritySource } from '@/shared/components/home-priority.types';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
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

/** Core's numbers, leaving out what "Agora" is already saying. */
function AdminNumbers({ capacities, ...props }: WidgetProps) {
  const priority = usePriority({
    ...props,
    capacities,
    sources: homePrioritySources,
  });
  return <AdminSummary {...props} priority={priority} />;
}

/**
 * Whether a serving caller has no shift, no availability request and nothing
 * new; `undefined` until every one of those reads has answered. A failed read
 * is not quiet, so Servindo keeps its place.
 */
export function useServingQuiet(props: HomeSectionProps): boolean | undefined {
  const dashboard = useVolunteerDashboard(props);
  const { query: checks, pending } = usePendingChecks(props);
  const unread = useUnreadNotifications(props);
  if (dashboard.isError || checks.isError || unread.isError) return false;
  // A copy kept on the device is not an answer yet.
  if (
    dashboard.isPending ||
    dashboard.isPlaceholderData ||
    checks.isPending ||
    unread.isPending
  )
    return undefined;
  return (
    !dashboard.data.nextAssignment &&
    dashboard.data.upcomingAssignments.length === 0 &&
    pending.length === 0 &&
    unread.unreadCount === 0
  );
}

/** To add a widget: write a component on `HomeWidget` that queries via `homeSectionQueryKey`, then add one entry here or to its Module's list (rendered in order, grouped by `role`). */
export const homeWidgets: WidgetDefinition[] = [
  // Only the two people a waiting Ownership Transfer names get an answer; it shows nothing otherwise.
  {
    id: 'ownership-transfer',
    capacity: () => true,
    span: 12,
    role: 'page',
    Component: OwnershipTransferLine,
    universal: true,
  },
  // A slim unread line, right under the page header; the shell bell carries the same count.
  {
    id: 'notifications',
    // A serving caller reads their notifications in the serving block's "O que mudou".
    capacity: (caps) => !caps.serving,
    span: 12,
    role: 'page',
    Component: NotificationSummary,
    universal: true,
  },
  ...schedulingHomeWidgets({ ServingActions, Leadership }),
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
    Component: AdminNumbers,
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
