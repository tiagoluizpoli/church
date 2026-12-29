import '@/shared/components/kind-chip.css';
import './home-dash.css';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  currentTimeOfDay,
  formatLongCalendarDay,
  now,
  today,
} from '@lunalabs/time';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarRange, Church, HandHeart } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type {
  ClearUnheldSectionsInput,
  HomeBannersProps,
  HomePageProps,
  HomeRoleSectionProps,
  PlainWelcomeProps,
  RoleLook,
  ServingOrderProps,
  WidgetCellsInput,
} from './home-page.types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { WorkspacePage } from '@/components/workspace-page';
import { PriorityLine } from '@/features/core/home/components/priority-line';
import { greeting } from '@/features/core/home/lib/greeting';
import { authClient } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { HomeError } from '@/shared/components/home-error';
import type {
  HomeRole,
  WidgetSpan,
} from '@/shared/components/home-widget-registry.types';
import { useHomeCapacities } from '@/shared/hooks/use-home-capacities';
import type { HomeCapacities } from '@/shared/hooks/use-home-capacities.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { churchOnlyWarningMessage } from '@/shared/utils/church-only-warning';
import { homeSectionQueryPrefix } from '@/shared/utils/home-query-keys';
import type { HomeSection } from '@/shared/utils/home-query-keys.types';
import { membershipRemovedMessage } from '@/shared/utils/membership-removal';
import { ministryJoinedMessage } from '@/shared/utils/ministry-invitation-result';
import { activeChurchApi } from '@/utils/api-instances';

function HomeBanners({ notice }: HomeBannersProps) {
  const banners: string[] = [];
  if (notice.accessDenied) banners.push(m.switch_church_access_denied());
  if (notice.removedFrom) {
    banners.push(membershipRemovedMessage({ churchName: notice.removedFrom }));
  }
  if (notice.joinedChurch && notice.invitedMinistry) {
    banners.push(
      churchOnlyWarningMessage({
        churchName: notice.joinedChurch,
        ministryName: notice.invitedMinistry,
      }),
    );
  }
  if (banners.length === 0) return null;
  return (
    <div className="space-y-2">
      {banners.map((banner) => (
        <Alert key={banner}>
          <AlertDescription>{banner}</AlertDescription>
        </Alert>
      ))}
    </div>
  );
}

function PlainWelcome({ churchId }: PlainWelcomeProps) {
  const optionsQuery = useQuery({
    queryKey: ['active-church', 'options'],
    queryFn: () => activeChurchApi.listActiveChurchOptions(),
    staleTime: 60_000,
  });
  const churchName = optionsQuery.data?.churches.find(
    (church) => church.churchId === churchId,
  )?.name;
  if (churchName) {
    return <p className="text-lg">{m.home_welcome({ churchName })}</p>;
  }
  if (optionsQuery.isPending)
    return (
      <Pending label={m.shell_church_loading()}>
        <Skeleton className="h-6 w-72" />
      </Pending>
    );
  return (
    <HomeError
      message={m.home_welcome_load_error()}
      onRetry={() => optionsQuery.refetch()}
    />
  );
}

const widgetSpanClass: Record<WidgetSpan, string> = {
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

/** Home's own sections, order and names, so each block says whose work it is. */
const ROLE_LOOK: Record<HomeRole, RoleLook> = {
  serving: {
    Icon: HandHeart,
    title: m.home_role_serving_title,
    hint: () => m.home_role_serving_hint(),
  },
  scheduling: {
    Icon: CalendarRange,
    title: m.home_role_scheduling_title,
    hint: (churchWide) =>
      churchWide
        ? m.home_role_scheduling_hint_admin()
        : m.home_role_scheduling_hint_leader(),
  },
  church: {
    Icon: Church,
    title: m.home_role_church_title,
    hint: () => m.home_role_church_hint(),
  },
};
const ROLES = Object.keys(ROLE_LOOK) as HomeRole[];
/** For someone who also leads or manages, while nothing in Servindo needs them. */
const QUIET_SERVING_ROLES: HomeRole[] = ['scheduling', 'church', 'serving'];

/** Orders the sections once the serving reads have answered, and keeps that order so nothing jumps. */
function ServingOrder({
  sectionProps,
  useServingQuiet,
  children,
}: ServingOrderProps) {
  const quiet = useServingQuiet(sectionProps);
  const [decided, setDecided] = useState(quiet);
  if (decided === undefined && quiet !== undefined) setDecided(quiet);
  if (decided === undefined) {
    return (
      <Pending label={m.home_loading()}>
        <Skeleton className="h-24 w-full" />
      </Pending>
    );
  }
  return children(decided ? QUIET_SERVING_ROLES : ROLES);
}

function HomeRoleSection({
  role,
  titled,
  churchWide,
  children,
}: HomeRoleSectionProps) {
  const { Icon, title, hint } = ROLE_LOOK[role];
  return (
    <section aria-labelledby={`home-role-${role}`} className="grid gap-4">
      <header className={cn('grid gap-1', !titled && 'sr-only')}>
        <div className="flex items-center gap-3">
          <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <h2 id={`home-role-${role}`} className="font-semibold text-xl">
            {title()}
          </h2>
          <span aria-hidden className="h-px flex-1 bg-border" />
        </div>
        <p className="text-muted-foreground text-sm">{hint(churchWide)}</p>
      </header>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">{children}</div>
    </section>
  );
}

/** Drop cached privileged reads of every section whose capacity is not held. */
function useClearUnheldSections({
  capacities,
  widgets,
}: ClearUnheldSectionsInput) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!capacities) return;
    const sections = new Set(
      widgets
        .map((widget) => widget.cacheSection)
        .filter((section): section is HomeSection => Boolean(section)),
    );
    for (const section of sections) {
      if (
        !widgets.some(
          (widget) =>
            widget.cacheSection === section && widget.capacity(capacities),
        )
      ) {
        queryClient.removeQueries({
          queryKey: homeSectionQueryPrefix({ section }),
        });
      }
    }
  }, [capacities, widgets, queryClient]);
}

/** Drop leadership reads cached under a broader (or any other) authority scope. */
function useClearStaleLeadershipScope(capacities: HomeCapacities | null) {
  const queryClient = useQueryClient();
  const leadershipScope = capacities?.leadershipScope;
  useEffect(() => {
    if (!leadershipScope) return;
    queryClient.removeQueries({
      queryKey: homeSectionQueryPrefix({ section: 'leadership' }),
      predicate: ({ queryKey }) => queryKey.at(-1) !== leadershipScope,
    });
  }, [leadershipScope, queryClient]);
}

/**
 * Home (`/app`): the common entry. The route hands every Module's widgets
 * and priority sources (`widgets`, `prioritySources`). Widgets mount by additive capacity and are
 * grouped into the caller's roles (Servindo, Liderança, Igreja, Home's own
 * order and names), each section titled when the caller holds more than one,
 * so an admin who serves can tell their own shifts from the Church's work. The
 * Priority shows in the section it belongs to. A plain Church Member sees a
 * neutral welcome only after the capability read succeeded.
 */
export function HomePage({
  notice,
  widgets,
  prioritySources,
  useServingQuiet,
}: HomePageProps) {
  const scope = useCallerCapabilitiesScope();
  const { churchTimezone } = useTimezone();
  const { data: session } = authClient.useSession();
  const churchDay = today({ instant: now(), timeZone: churchTimezone });
  const state = useHomeCapacities();
  const capacities = state.status === 'ready' ? state.capacities : null;
  useClearUnheldSections({ capacities, widgets });
  useClearStaleLeadershipScope(capacities);

  useEffect(() => {
    if (notice.joinedMinistry) {
      toast.success(
        ministryJoinedMessage({ ministryName: notice.joinedMinistry }),
      );
    }
  }, [notice.joinedMinistry]);

  useEffect(() => {
    if (notice.invitationDeclined) {
      toast.success(m.ministry_invitation_declined_toast());
    }
  }, [notice.invitationDeclined]);

  const sectionProps = scope?.userId
    ? {
        churchId: scope.churchId,
        userId: scope.userId,
        scope: capacities?.leadershipScope ?? '',
      }
    : null;

  const holdsSection = capacities
    ? widgets.some((widget) => !widget.universal && widget.capacity(capacities))
    : false;

  const held = Object.groupBy(
    capacities ? widgets.filter((widget) => widget.capacity(capacities)) : [],
    (widget) => widget.role,
  );
  const widgetCells = ({ widgets = [] }: WidgetCellsInput) =>
    widgets.map(({ id, span, Component }) =>
      sectionProps && capacities ? (
        <div key={id} className={cn(widgetSpanClass[span], 'empty:hidden')}>
          <Component {...sectionProps} capacities={capacities} />
        </div>
      ) : null,
    );

  const roleSections = (order: HomeRole[]) => {
    const sections = order.filter((role) => held[role]);
    return sections.map((role) => (
      <HomeRoleSection
        key={role}
        role={role}
        titled={sections.length > 1}
        churchWide={capacities?.churchWide ?? false}
      >
        {widgetCells({ widgets: held[role] })}
      </HomeRoleSection>
    ));
  };

  return (
    <WorkspacePage>
      <header>
        {/* The Church is named in the shell (sidebar, mobile header); Home greets the person. */}
        <h1 className="font-semibold text-3xl">
          {greeting({
            hour: Number(
              currentTimeOfDay({ timeZone: churchTimezone }).slice(0, 2),
            ),
            name: session?.user.name,
          })}
        </h1>
        <p className="text-muted-foreground">
          {formatLongCalendarDay({ day: churchDay, locale: getLocale() })}
        </p>
      </header>
      <HomeBanners notice={notice} />
      {state.status === 'error' ? (
        <HomeError message={m.home_load_error()} onRetry={state.retry} />
      ) : !capacities || !sectionProps ? (
        <Pending label={m.home_loading()}>
          <Skeleton className="h-24 w-full" />
        </Pending>
      ) : (
        // `home-dash` carries the dashboard's spotlight tokens to every section.
        <div className="home-dash grid gap-10">
          <div className="hidden grid-cols-1 gap-4 has-[>:not(:empty)]:grid md:grid-cols-12">
            <div className="empty:hidden md:col-span-12">
              {holdsSection ? (
                <PriorityLine
                  {...sectionProps}
                  capacities={capacities}
                  sources={prioritySources}
                />
              ) : (
                <PlainWelcome churchId={sectionProps.churchId} />
              )}
            </div>
            {widgetCells({ widgets: held.page })}
          </div>
          {capacities.serving &&
          (capacities.leadership || capacities.church) ? (
            <ServingOrder
              sectionProps={sectionProps}
              useServingQuiet={useServingQuiet}
            >
              {roleSections}
            </ServingOrder>
          ) : (
            roleSections(ROLES)
          )}
        </div>
      )}
    </WorkspacePage>
  );
}
