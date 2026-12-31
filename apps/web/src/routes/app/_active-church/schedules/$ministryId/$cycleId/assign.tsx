import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import {
  createFileRoute,
  Link,
  notFound,
  useRouter,
} from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { CycleBuilder } from '@/features/scheduling/components/builder/cycle-builder';
import { SchedulePublish } from '@/features/scheduling/components/builder/schedule-publish';
import { ScheduleExport } from '@/features/scheduling/components/prepare/schedule-export';
import { ScheduleScreenSwitch } from '@/features/scheduling/components/schedule-screen-switch';
import { useCycleBuilder } from '@/features/scheduling/hooks/use-cycle-builder';
import { useSchedule } from '@/features/scheduling/hooks/use-schedule';
import { FallbackPanel } from '@/shared/components/full-screen-fallback';
import { RetryAlert } from '@/shared/components/retry-alert';
import { NotFoundScreen } from '@/shared/components/route-fallbacks';
import { adminApi } from '@/utils/api-instances';

const assignSearchSchema = z.object({
  /** The id an N7 swap request alert (bell or email) deep-links with. */
  swapRequest: z.string().optional(),
  /** The date strip's selected days, `2027-01-06,2027-01-13`; a malformed value shows every date. */
  days: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})*$/)
    .optional()
    .catch(undefined),
  /** Opens Exportar, as the Event groups tab's way back does. */
  export: z.boolean().optional().catch(undefined),
});

export const Route = createFileRoute(
  '/app/_active-church/schedules/$ministryId/$cycleId/assign',
)({
  validateSearch: assignSearchSchema,
  component: EventBuilderRoute,
  notFoundComponent: NotFoundScreen,
});

// Shell host for the cycle-centric Event Builder canvas (US1/US2/US3/US6).
// It loads the batched builder read model and owns assignment mutations.
function EventBuilderRoute() {
  const { ministryId, cycleId } = Route.useParams();
  const router = useRouter();
  const {
    data,
    sendUpdates,
    query,
    createAssignment,
    deleteAssignment,
    reassignAssignment,
    moveAssignment,
  } = useCycleBuilder({ cycleId, ministryId });
  // The Schedule summary, also read by Publicar: its Cycle state says past, as on the Schedule page.
  const schedule = useSchedule({ ministryId, cycleId });

  const status =
    query.isError && isAxiosError(query.error)
      ? query.error.response?.status
      : undefined;
  const navigate = Route.useNavigate();
  const {
    swapRequest: linkedSwapRequestId,
    days,
    export: exportRequested = false,
  } = Route.useSearch();
  // Back from the Event groups tab: the dialog opens once, then the URL forgets it.
  const forgetExportRequest = useCallback(() => {
    void navigate({
      search: (previous) => ({ ...previous, export: undefined }),
      replace: true,
    });
  }, [navigate]);
  // Opened from the work bar's button or its "Mais ações" row.
  const [exportOpen, setExportOpen] = useState(exportRequested);
  const selectedDates = useMemo(
    () =>
      // list-order: the days picked in the URL, in calendar order
      [...new Set(days?.split(','))].sort(),
    [days],
  );
  const swapRequestList = useQuery({
    queryKey: ['ministry-swap-requests', ministryId, cycleId],
    queryFn: () =>
      adminApi.listMinistrySwapRequests(ministryId, {
        cycleId,
        status: 'open',
      }),
  });
  const swapRequests = useMemo(
    () => swapRequestList.data?.schedules.flatMap(({ requests }) => requests),
    [swapRequestList.data],
  );
  const [selectedSwapRequestId, setSelectedSwapRequestId] = useState<string>();
  // Open the linked request only once the list has settled, so a slow list
  // never reads an open request as resolved. One no longer open shows its
  // outcome read-only; an unknown id leaves the board with a message.
  const listSettled = !swapRequestList.isPending;
  useEffect(() => {
    if (!linkedSwapRequestId || !listSettled) return;
    setSelectedSwapRequestId(linkedSwapRequestId);
    void navigate({
      search: (previous) => ({ ...previous, swapRequest: undefined }),
      replace: true,
    });
  }, [linkedSwapRequestId, listSettled, navigate]);
  useEffect(() => {
    if (status === 401) {
      const { href } = router.state.location;
      void navigate({
        to: '/login',
        search: { redirect: href },
        replace: true,
      });
    }
  }, [status, navigate, router]);

  if (query.isError) {
    if (status === 401) return null;
    // Said in place: a no-access redirect raced the swap link's search navigate (#1608).
    if (status === 403) {
      return (
        <FallbackPanel
          title={m.builder_leaders_only_title()}
          description={m.builder_leaders_only_description()}
        >
          <Link to="/app" className={buttonVariants({ className: 'min-h-11' })}>
            {m.shell_error_go_home()}
          </Link>
        </FallbackPanel>
      );
    }
    if (status === 404) throw notFound();
    // Said in place with a retry, as Horários does, not the crash screen.
    return (
      <RetryAlert
        message={m.prepare_schedule_error()}
        testId="builder-retryable-error-state"
        disabled={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }

  if (query.isLoading || !query.data || !data) {
    return (
      <Pending label={m.builder_board_loading()} className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-80 w-full" />
      </Pending>
    );
  }

  return (
    <div
      data-testid="event-builder-route"
      data-ministry-id={ministryId}
      data-cycle-id={cycleId}
    >
      <CycleBuilder
        data={data}
        cycleId={cycleId}
        ministryId={ministryId}
        cycleName={query.data.cycle.name}
        ministryName={schedule.data?.ministry.name}
        cycleStartDate={query.data.cycle.startDate}
        cycleEndDate={query.data.cycle.endDate}
        pastCycle={schedule.data?.cycle.state === 'past'}
        stage={schedule.data?.stage}
        isSendingUpdates={sendUpdates.isPending}
        onSendUpdates={() => sendUpdates.mutate()}
        createAssignment={createAssignment}
        deleteAssignment={deleteAssignment}
        reassignAssignment={reassignAssignment}
        moveAssignment={moveAssignment}
        syncedAt={query.dataUpdatedAt}
        isRefreshing={query.isFetching}
        swapRequests={swapRequests}
        selectedSwapRequestId={selectedSwapRequestId}
        onSelectSwapRequest={setSelectedSwapRequestId}
        selectedDates={selectedDates}
        publishAction={
          <SchedulePublish ministryId={ministryId} cycleId={cycleId} />
        }
        screenSwitch={
          <ScheduleScreenSwitch ministryId={ministryId} cycleId={cycleId} />
        }
        exportAction={
          <ScheduleExport
            ministryId={ministryId}
            cycleId={cycleId}
            initialOpen={exportRequested}
            onOpened={exportRequested ? forgetExportRequest : undefined}
            open={exportOpen}
            onOpenChange={setExportOpen}
          />
        }
        onOpenExport={() => setExportOpen(true)}
        onSelectedDatesChange={(next) =>
          void navigate({
            search: (previous) => ({
              ...previous,
              days: next.length ? next.join(',') : undefined,
            }),
            replace: true,
          })
        }
      />
    </div>
  );
}
