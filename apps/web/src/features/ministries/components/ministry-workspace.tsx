import { m } from '@church/i18n/messages';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import {
  MinistrySetupGuide,
  useMinistrySetupGuide,
} from './ministry-setup-guide';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import type {
  MinistryTab,
  MinistryWorkspaceProps,
} from '@/features/ministries/components/ministry-workspace.types';
import { useMinistrySummary } from '@/features/ministries/ministry-members-queries';
import { classifyMinistryReadError } from '@/features/ministries/ministry-name';
import {
  useMinistry,
  useSectorList,
} from '@/features/ministries/ministry-queries';
import { useMinistryRoles } from '@/features/ministries/role-queries';
import { cn } from '@/lib/utils';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** Routed tabs, in the order #385 fixes; Settings is ChurchAdmin-only. */
const MINISTRY_TABS: MinistryTab[] = [
  {
    to: '/app/ministries/$ministryId/operational',
    label: m.ministry_tab_structure,
  },
  {
    to: '/app/ministries/$ministryId/members',
    label: m.ministry_tab_members,
  },
  {
    to: '/app/ministries/$ministryId/usual-setup',
    label: m.ministry_tab_usual_setup,
  },
  {
    to: '/app/ministries/$ministryId/event-groups',
    label: m.ministry_tab_event_groups,
  },
  {
    to: '/app/ministries/$ministryId/settings',
    label: m.ministry_tab_settings,
    adminOnly: true,
  },
];

/** Resolves the Ministry once for every tab; refusals replace the whole workspace. */
export function MinistryWorkspace({ ministryId }: MinistryWorkspaceProps) {
  const { isChurchAdmin } = useCallerCapabilities();
  const ministryQuery = useMinistry({ ministryId });
  const [dismissedOpen, setGuideOpen, dismissGuide] = useMinistrySetupGuide();
  const sectors = useSectorList({ ministryId });
  const roles = useMinistryRoles({ ministryId });
  const counts = useMinistrySummary({ ministryId }).data;
  // A Ministry with a Sector and a Role is already set up: nothing to guide.
  const isConfigured =
    (sectors.data?.sectors.length ?? 0) > 0 &&
    (roles.data?.roles.length ?? 0) > 0;
  // Until both reads settle we cannot tell; a failed read falls back to dismissal alone.
  const isUndecided = sectors.isPending || roles.isPending;
  const canGuide = !isConfigured && !isUndecided;
  const guideOpen = dismissedOpen && canGuide;
  const tabList = useRef<HTMLUListElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Keeps the active tab on screen in a narrow, scrolling bar. Instant, never smooth, and only the bar scrolls:
  // scrollIntoView would also scroll the page past the intro panel on a short phone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run on navigation and when admin-only tabs appear
  useEffect(() => {
    const bar = tabList.current;
    const active = bar?.querySelector('[data-status="active"]');
    if (!bar || !active) return;
    const tab = active.getBoundingClientRect();
    const view = bar.getBoundingClientRect();
    // Honour the bar's scroll padding, as scrollIntoView did; round out so no fraction of the tab stays clipped.
    const pad =
      Number.parseFloat(getComputedStyle(bar).scrollPaddingInlineEnd) || 0;
    if (tab.left < view.left) bar.scrollLeft -= Math.ceil(view.left - tab.left);
    else if (tab.right > view.right)
      bar.scrollLeft += Math.ceil(tab.right - view.right + pad);
  }, [pathname, ministryQuery.isSuccess, isChurchAdmin]);

  function reopenGuide() {
    try {
      localStorage.removeItem('ministry-setup-guide-dismissed');
    } catch {}
    setGuideOpen(true);
  }

  if (ministryQuery.isLoading) {
    return (
      <Pending label={m.ministry_loading()} className="space-y-3">
        <Skeleton className="h-10 w-full max-w-64" />
        <Skeleton className="h-8 w-full max-w-96" />
      </Pending>
    );
  }

  if (ministryQuery.isError) {
    const kind = classifyMinistryReadError({ error: ministryQuery.error });
    if (kind === 'failed') {
      return (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center gap-3">
            <span>{m.ministries_load_failed()}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => ministryQuery.refetch()}
            >
              {m.ministries_retry()}
            </Button>
          </AlertDescription>
        </Alert>
      );
    }
    return (
      <div className="space-y-3" role="status">
        <p className="text-muted-foreground">
          {kind === 'forbidden' ? m.shell_no_access() : m.ministry_not_found()}
        </p>
        <Link
          to="/app/ministries"
          className="text-sm underline underline-offset-2"
        >
          {m.ministry_back_to_list()}
        </Link>
      </div>
    );
  }

  const tabs = MINISTRY_TABS.filter((tab) => isChurchAdmin || !tab.adminOnly);

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={ministryQuery.data?.name ?? ''}
        description={m.ministry_workspace_description()}
        aside={
          counts ? (
            <ul
              aria-label={m.ministry_summary_label()}
              className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end"
            >
              <li>
                <HeaderStatChip
                  testId="ministry-members-leaders-chip"
                  label={m.people_stat_leaders()}
                  value={counts.leaders}
                />
              </li>
              <li>
                <HeaderStatChip
                  testId="ministry-members-volunteers-chip"
                  label={m.people_stat_volunteers()}
                  value={counts.volunteers}
                />
              </li>
              <li>
                <HeaderStatChip
                  testId="ministry-sectors-chip"
                  label={m.ministry_summary_sectors()}
                  value={counts.sectors}
                />
              </li>
              <li>
                <HeaderStatChip
                  testId="ministry-roles-chip"
                  label={m.ministry_summary_roles()}
                  value={counts.roles}
                />
              </li>
              {/* Only a gap worth a glance: a Role nobody can be scheduled in. */}
              {counts.rolesWithoutMembers > 0 && (
                <li>
                  <HeaderStatChip
                    testId="ministry-roles-without-members-chip"
                    label={m.ministry_summary_roles_without_members()}
                    value={counts.rolesWithoutMembers}
                  />
                </li>
              )}
            </ul>
          ) : undefined
        }
      />
      {/* The intro panel is informational only; the guide's reopen lives in the body, above the tabs. */}
      {canGuide && !guideOpen && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={reopenGuide}
          className="self-start text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          {m.ministry_setup_guide_open()}
        </Button>
      )}
      <MinistrySetupGuide open={guideOpen} onDismiss={dismissGuide} />
      <nav aria-label={m.ministry_tabs_label()}>
        <ul
          ref={tabList}
          className="flex scroll-pe-1 gap-1 overflow-x-auto border-border border-b pe-1 pb-px"
        >
          {tabs.map((tab) => (
            <li key={tab.to}>
              <Link
                to={tab.to}
                params={{ ministryId }}
                className={cn(
                  '-mb-px inline-block whitespace-nowrap border-transparent border-b-2 px-3 py-2 font-medium text-muted-foreground text-sm hover:text-foreground',
                  // Inset: the scroll container would clip an outer ring.
                  'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                  'data-[status=active]:border-primary data-[status=active]:text-foreground',
                )}
              >
                {tab.label()}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </WorkspacePage>
  );
}
