import { createFileRoute, redirect } from '@tanstack/react-router';
import { PlanningAdmin } from '@/features/core/calendar/components/planning-admin';
import { isForbiddenError } from '@/features/core/calendar/components/planning-admin/is-forbidden-error';
import { CycleSchedulesLink } from '@/features/scheduling/components/cycle-schedules-link';
import { schedulingCalendarChangeReads } from '@/features/scheduling/utils/calendar-change-reads';
import { CalendarChangeReadsProvider } from '@/shared/components/calendar-change-reads';
import { CycleActionProvider } from '@/shared/components/cycle-actions';
import { ENTRY_GATE_STALE_TIME_MS } from '@/shared/utils/entry-gate-cache';
import { adminApi } from '@/utils/api-instances';

export const Route = createFileRoute('/app/_active-church/_planning-admin')({
  component: CyclesRoute,
  beforeLoad: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData({
        queryKey: ['cycles'],
        queryFn: () => adminApi.listCycles(),
        meta: { showsOwnError: true },
        staleTime: ENTRY_GATE_STALE_TIME_MS,
        // Fail fast: an outage must reach the full-screen reconnecting state,
        // not retry forever behind the guard (#906).
        retry: false,
      });
    } catch (error) {
      if (isForbiddenError({ error })) {
        redirect({ to: '/app', throw: true });
      }
      throw error;
    }
  },
});

function CyclesRoute() {
  return (
    <CalendarChangeReadsProvider reads={schedulingCalendarChangeReads}>
      <CycleActionProvider action={CycleSchedulesLink}>
        <PlanningAdmin />
      </CycleActionProvider>
    </CalendarChangeReadsProvider>
  );
}
