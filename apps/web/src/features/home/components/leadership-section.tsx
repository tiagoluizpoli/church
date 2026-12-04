import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ChevronRight,
  CircleSlash,
  ClipboardList,
  ListTodo,
  MessageCircleQuestion,
  Send,
  UsersRound,
} from 'lucide-react';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import { HomeWidget } from '@/features/home/components/home-widget';
import type { WidgetProps } from '@/features/home/components/home-widget-registry.types';
import type { KindLook } from '@/features/home/components/my-serving-section.types';
import {
  PrioritySpotlight,
  spotlightOf,
} from '@/features/home/components/priority-line';
import { usePriority } from '@/features/home/hooks/use-priority';
import { homeSectionQueryKey } from '@/features/home/lib/home-query-keys';
import { priorityRole } from '@/features/home/lib/priority';
import { ScheduleStatus } from '@/features/scheduling/components/prepare/schedule-rows';
import type { ListSchedules200SchedulesItem } from '@/infrastructure/api/churchAPI.schemas';
import { cn } from '@/lib/utils';
import { adminApi } from '@/utils/api-instances';

interface LeadershipSectionProps extends HomeSectionProps {
  scope: string;
}
const LEADERSHIP_PAGE_SIZE = 5;

/** Each stage's icon and chip colour, so the list reads by colour before words. */
const STAGE_LOOK: Record<ListSchedules200SchedulesItem['stage'], KindLook> = {
  ['to_prepare']: { Icon: ClipboardList, tone: 'notice' },
  asking: { Icon: MessageCircleQuestion, tone: 'answer' },
  assigning: { Icon: UsersRound, tone: 'serve' },
  published: { Icon: Send, tone: 'time' },
  ['not_serving']: { Icon: CircleSlash, tone: 'agenda' },
};
export function useHomeSchedules({
  churchId,
  userId,
  scope,
}: LeadershipSectionProps) {
  return useQuery({
    queryKey: homeSectionQueryKey({
      section: 'leadership',
      churchId,
      userId,
      parts: ['schedules', scope],
    }),
    queryFn: () =>
      adminApi.listSchedules({
        attention: 'true',
        limit: LEADERSHIP_PAGE_SIZE,
      }),
  });
}
export function LeadershipSection(props: LeadershipSectionProps) {
  const query = useHomeSchedules(props);
  const schedules = query.data?.schedules ?? [];
  return (
    <HomeWidget
      title={m.home_attention_schedules()}
      icon={<ListTodo aria-hidden className="size-4" />}
      tone="notice"
      loading={query.isPending}
      error={
        query.isError
          ? { message: m.schedules_error(), retry: () => query.refetch() }
          : undefined
      }
      action={
        schedules.length > 0 ? (
          <Link
            to="/app/schedules"
            search={{ attention: true }}
            className="inline-flex min-h-11 items-center underline"
          >
            {m.home_see_all()}
          </Link>
        ) : undefined
      }
    >
      {schedules.length ? (
        // Two columns when the card has the row to itself, so a short row does not stretch across the page.
        <ul className="grid @3xl:grid-cols-2 @3xl:gap-x-8">
          {schedules.map((row) => {
            const { Icon, tone } = STAGE_LOOK[row.stage];
            return (
              <li
                key={`${row.ministry.id}:${row.cycle.id}`}
                className="border-t @3xl:nth-2:border-t-0 first:border-t-0"
              >
                <Link
                  to="/app/schedules/$ministryId/$cycleId"
                  params={{
                    ministryId: row.ministry.id,
                    cycleId: row.cycle.id,
                  }}
                  className="radius-control -mx-2 flex min-h-14 items-center gap-3 px-2 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span
                    aria-hidden
                    className="dash-chip shrink-0"
                    data-tone={tone}
                  >
                    <Icon className="size-4" />
                  </span>
                  {/* One line on a wide card; ministry over cycle on a phone. */}
                  <span className="flex min-w-0 flex-1 @lg:flex-row flex-col @lg:items-baseline @lg:gap-1.5">
                    {/* The spaces and the dot keep the link's name "Kids · Janeiro 2027" when the dot is hidden on a phone. */}
                    <span className="font-semibold">{row.ministry.name}</span>{' '}
                    <span className="@lg:inline hidden text-muted-foreground">
                      ·
                    </span>{' '}
                    <span className="@lg:text-base text-muted-foreground text-sm">
                      {row.cycle.name}
                    </span>
                  </span>
                  <ScheduleStatus row={row} showOutstanding />
                  <ChevronRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{m.home_leadership_empty()}</p>
      )}
    </HomeWidget>
  );
}

/**
 * The lead row of the scheduling section: the leader's Priority (the cycle's
 * biggest gap or its unanswered requests) beside the schedules that need
 * them; the list takes the row alone when the Priority is about something else.
 */
export function SchedulingFocus({ capacities, ...props }: WidgetProps) {
  const priority = usePriority({ ...props, capacities });
  const lead =
    priority && priorityRole(priority) === 'scheduling'
      ? spotlightOf({ priority })
      : null;
  // The list keeps one place in the tree, so it is not remounted when the Priority arrives.
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {lead ? (
        <div className="min-w-0 lg:col-span-5">
          <PrioritySpotlight priority={lead} />
        </div>
      ) : null}
      <div className={cn('min-w-0', lead ? 'lg:col-span-7' : 'lg:col-span-12')}>
        <LeadershipSection {...props} />
      </div>
    </div>
  );
}
