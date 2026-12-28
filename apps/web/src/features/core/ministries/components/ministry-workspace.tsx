import { m } from '@church/i18n/messages';
import { Link, Outlet } from '@tanstack/react-router';
import { useRef } from 'react';
import {
  MinistrySetupGuide,
  useMinistrySetupGuide,
} from './ministry-setup-guide';
import { DocumentTitle } from '@/shared/hooks/use-document-title';
import './ministry-workspace.css';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { classifyMinistryReadError } from '@/features/core/ministries/ministry-name';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import type { MinistryWorkspaceProps } from '@/shared/components/ministry-sections.types';
import { useActiveTabInView } from '@/shared/hooks/use-active-tab-in-view';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { useMinistrySummary } from '@/shared/queries/ministry-members-queries';
import { useMinistry, useSectorList } from '@/shared/queries/ministry-queries';
import { useMinistryRoles } from '@/shared/queries/role-queries';

/** Resolves the Ministry once for every tab; refusals replace the whole workspace. Each Module's tabs and guide steps come from the route. */
export function MinistryWorkspace({
  ministryId,
  tabs: moduleTabs,
  guideSteps,
}: MinistryWorkspaceProps) {
  const { access } = useCallerCapabilities();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  // An adminOnly tab is for who may change the Church's Ministries.
  const changesMinistries = access.can({
    permission: 'core:ministries.change',
    record: { churchId },
  });
  const ministryQuery = useMinistry({ ministryId });
  const [dismissedOpen, setGuideOpen, dismissGuide] = useMinistrySetupGuide();
  const sectors = useSectorList({ ministryId });
  const roles = useMinistryRoles({ ministryId });
  const counts = useMinistrySummary({ ministryId }).data;
  // A Ministry with a Sector and a Role is already set up: nothing to guide.
  const isConfigured =
    (sectors.data?.sectors.length ?? 0) > 0 &&
    (roles.data?.roles.length ?? 0) > 0;
  // Until both reads settle we cannot tell; a failed read says so instead of guiding a set-up Ministry.
  const isUndecided = sectors.isPending || roles.isPending;
  const setupCheckFailed = !isConfigured && (sectors.isError || roles.isError);
  const canGuide = !isConfigured && !isUndecided && !setupCheckFailed;
  const guideOpen = dismissedOpen && canGuide;
  const tabList = useRef<HTMLUListElement>(null);
  useActiveTabInView({
    tabList,
    dependencies: [
      ministryQuery.isSuccess,
      changesMinistries,
      moduleTabs.length,
    ],
  });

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
            <span>{m.ministry_load_failed()}</span>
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
        <DocumentTitle
          name={
            kind === 'forbidden'
              ? m.shell_no_access_title()
              : m.shell_not_found_title()
          }
          rank="state"
        />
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

  const tabs = moduleTabs.filter((tab) => changesMinistries || !tab.adminOnly);

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={ministryQuery.data?.name ?? ''}
        description={
          schedulingOff
            ? m.ministry_workspace_description_scheduling_off()
            : m.ministry_workspace_description()
        }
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
      {setupCheckFailed ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center gap-3">
            <span>{m.ministry_setup_check_failed()}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (sectors.isError) void sectors.refetch();
                if (roles.isError) void roles.refetch();
              }}
            >
              {m.common_retry()}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <MinistrySetupGuide
        open={guideOpen}
        steps={guideSteps}
        onDismiss={dismissGuide}
      />
      <nav aria-label={m.ministry_tabs_label()}>
        <ul
          ref={tabList}
          className="ministry-tabs flex scroll-ps-6 scroll-pe-10 gap-1 overflow-x-auto border-border border-b pe-1 pb-px"
        >
          {tabs.map((tab) => (
            <li key={tab.to}>
              <Link
                to={tab.to}
                params={{ ministryId }}
                className={cn(
                  '-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-transparent border-b-2 px-3 py-2 font-medium text-muted-foreground text-sm hover:text-foreground md:min-h-0',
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
