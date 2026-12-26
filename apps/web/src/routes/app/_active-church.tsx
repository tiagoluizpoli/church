import type { QueryKey } from '@tanstack/react-query';
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AppShell } from '@/components/app-shell';
import { LockNotice } from '@/features/billing/components/lock-notice';
import { OverduePayProvider } from '@/features/billing/components/overdue-pay-button';
import { billingAccessReads } from '@/features/billing/utils/access-reads';
import { useCycleBreadcrumb } from '@/features/core/calendar/hooks/use-cycle-breadcrumb';
import { useCycleEventBreadcrumbs } from '@/features/core/calendar/hooks/use-cycle-event-breadcrumbs';
import { useTemplateBreadcrumb } from '@/features/core/calendar/hooks/use-template-breadcrumb';
import { useInvitationBreadcrumbs } from '@/features/core/invitations/invitation-queries';
import { NotificationBell } from '@/features/core/notifications/components/notification-bell';
import { usePersonBreadcrumb } from '@/features/core/people/people-queries';
import { useUsualSetupBlockBreadcrumb } from '@/features/scheduling/components/usual-setup/usual-setup-queries';
import { useMinistryBreadcrumb } from '@/features/scheduling/hooks/use-ministry-breadcrumb';
import { usePreparationBlockBreadcrumbs } from '@/features/scheduling/hooks/use-preparation-block-breadcrumbs';
import { useScheduleCycleBreadcrumb } from '@/features/scheduling/hooks/use-schedule-cycle-breadcrumb';
import { schedulingAccessReads } from '@/features/scheduling/utils/access-reads';
import { useAssignmentBreadcrumb } from '@/features/scheduling/volunteers/hooks/use-assignment-breadcrumb';
import { useAvailabilityCheckBreadcrumb } from '@/features/scheduling/volunteers/hooks/use-availability-check-breadcrumb';
import { useMyMinistryScheduleBreadcrumb } from '@/features/scheduling/volunteers/hooks/use-my-ministry-schedule-breadcrumb';
import type { ActiveChurchContentsProps } from '@/routes/app/-active-church.types';
import { AccessReadsProvider } from '@/shared/components/access-reads';
import { ActiveChurchProviders } from '@/shared/components/active-church-providers';
import { ShellErrorFallback } from '@/shared/components/route-fallbacks';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { requireChurchTimezone } from '@/shared/utils/active-church-timezone';
import {
  extractRequestedChurchId,
  resolveCrossChurchDeepLink,
  stripCrossChurchLinkParam,
} from '@/shared/utils/cross-church-link';
import {
  getCachedActiveChurchStatus,
  invalidateActiveChurchStatus,
} from '@/shared/utils/entry-gate-cache';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import { isModuleOff } from '@/shared/utils/module-state';
import { selectActiveChurch } from '@/shared/utils/select-active-church';
import { activeChurchApi } from '@/utils/api-instances';

/** Every Module's reads that follow a person's access, refreshed or dropped by Core. */
const accessReads: readonly QueryKey[] = [
  ...schedulingAccessReads,
  ...billingAccessReads,
];

export const Route = createFileRoute('/app/_active-church')({
  component: ActiveChurchLayout,
  // Session or Active Church resolution failed: there is no shell to render inside.
  errorComponent: ShellErrorFallback,
  beforeLoad: async ({ search, location, context }) => {
    // The entry gate's one source of truth: revalidates Church Membership
    // server-side on every load and covers every branch — an already-set
    // Church that no longer checks out, several Memberships with none active,
    // and no Membership at all — rather than only the first of those.
    const status = await getCachedActiveChurchStatus({
      queryClient: context.queryClient,
    });
    const { membershipRemovedFrom } = status;
    // Every redirect below carries it, so the destination can explain a
    // just-removed Church Membership.
    const removalSearch = { removedFrom: membershipRemovedFrom };

    const requestedChurchId = extractRequestedChurchId({ search });
    const currentChurchId =
      status.status === 'resolved' ? status.churchId : null;
    if (requestedChurchId && requestedChurchId !== currentChurchId) {
      // Cached under the query key /select-church and /switch-church-confirm
      // already read from, so a redirect to either shows this list instantly
      // instead of firing a second request for data just fetched here.
      const { churches } = await context.queryClient.ensureQueryData({
        queryKey: ['active-church', 'options'],
        queryFn: () => activeChurchApi.listActiveChurchOptions(),
        // Fail fast: an outage must reach the full-screen reconnecting state,
        // not retry forever behind the guard (#906).
        retry: false,
      });
      const decision = resolveCrossChurchDeepLink({
        requestedChurchId,
        currentChurchId,
        memberChurchIds: churches.map((church) => church.churchId),
      });

      if (decision.kind === 'auto-select') {
        // No existing context is being displaced, so the target Church
        // becomes Active silently and the originally requested destination
        // loads normally below — spec.md §1.5.
        const selected = await selectActiveChurch({
          churchId: decision.churchId,
        });
        invalidateActiveChurchStatus({ queryClient: context.queryClient });
        if (selected.status === 'resolved') {
          return requireChurchTimezone({ status: selected });
        }
        // Not selected after all: the unresolved-status redirects below apply.
      }

      if (decision.kind === 'needs-confirmation') {
        throw redirect({
          to: '/app/switch-church-confirm',
          search: {
            target: decision.churchId,
            redirect: stripCrossChurchLinkParam({ href: location.href }),
          },
        });
      }

      if (decision.kind === 'access-denied') {
        // Keep the current Active Church; a generic denial never reveals
        // whether the linked resource exists in the target Church.
        leaveHomeNotice({ accessDenied: true });
        throw redirect({ to: '/app' });
      }
    }

    if (status.status !== 'resolved') {
      if (status.status === 'selection_required') {
        // The lobby lands on the page being opened once a Church is chosen (#1584).
        throw redirect({
          to: '/app/select-church',
          search: { ...removalSearch, redirect: location.href },
        });
      }
      throw redirect({
        to: '/app/no-access',
        search: removalSearch,
      });
    }
    if (membershipRemovedFrom) {
      // The one remaining Membership just auto-selected silently — land on
      // Home specifically (not whatever route was in flight) so the
      // explanation has a stable, always-reachable place to show.
      leaveHomeNotice({ removedFrom: membershipRemovedFrom });
      throw redirect({ to: '/app' });
    }

    // Resolved through `beforeLoad`, which blocks: every route under the
    // layout renders with the right zone on first paint, and a church switch
    // re-runs this gate and hands the layout the new one (ADR-0003, #150).
    return requireChurchTimezone({ status });
  },
});

function ActiveChurchLayout() {
  const { churchId, churchTimezone, session } = Route.useRouteContext();
  const cycleBreadcrumb = useCycleBreadcrumb();
  const templateBreadcrumb = useTemplateBreadcrumb();
  const personBreadcrumb = usePersonBreadcrumb({ churchId });
  const cycleEventBreadcrumbs = useCycleEventBreadcrumbs();
  const invitationBreadcrumbs = useInvitationBreadcrumbs({ churchId });
  const overrides = [
    cycleBreadcrumb,
    templateBreadcrumb,
    personBreadcrumb,
    ...cycleEventBreadcrumbs,
    ...invitationBreadcrumbs,
  ].filter((override) => override !== null);
  const breadcrumbOverrides = overrides.length > 0 ? overrides : undefined;

  return (
    <ActiveChurchProviders
      churchId={churchId}
      churchTimezone={churchTimezone}
      userId={session?.data?.user.id ?? null}
    >
      <AccessReadsProvider reads={accessReads}>
        <ActiveChurchContents
          churchId={churchId}
          breadcrumbOverrides={breadcrumbOverrides}
        />
      </AccessReadsProvider>
    </ActiveChurchProviders>
  );
}

function ActiveChurchContents({
  churchId,
  breadcrumbOverrides = [],
}: ActiveChurchContentsProps) {
  // A crumb never asks Scheduling before it is known to be on.
  const { isResolving, modulesOn } = useCallerCapabilities();
  const schedulingReads =
    !isResolving && !isModuleOff({ module: 'scheduling', modulesOn });
  const schedulingBreadcrumbs = [
    useScheduleCycleBreadcrumb({ schedulingReads }),
    useMinistryBreadcrumb({ schedulingReads }),
    useUsualSetupBlockBreadcrumb({ churchId, schedulingReads }),
  ].filter((override) => override !== null);
  const preparationBreadcrumbs = usePreparationBlockBreadcrumbs({
    schedulingReads,
  });
  const checkBreadcrumb = useAvailabilityCheckBreadcrumb();
  const checkBreadcrumbs = checkBreadcrumb ? [checkBreadcrumb] : [];
  const myScheduleBreadcrumbs = useMyMinistryScheduleBreadcrumb();
  const assignmentBreadcrumb = useAssignmentBreadcrumb();
  const assignmentBreadcrumbs = assignmentBreadcrumb
    ? [assignmentBreadcrumb]
    : [];
  return (
    <OverduePayProvider>
      <AppShell
        breadcrumbOverrides={[
          ...breadcrumbOverrides,
          ...schedulingBreadcrumbs,
          ...preparationBreadcrumbs,
          ...checkBreadcrumbs,
          ...myScheduleBreadcrumbs,
          ...assignmentBreadcrumbs,
        ]}
        notificationBell={<NotificationBell />}
        notice={<LockNotice />}
      >
        <Outlet />
      </AppShell>
    </OverduePayProvider>
  );
}
