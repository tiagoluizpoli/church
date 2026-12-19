import { createFileRoute } from '@tanstack/react-router';
import { useCallback } from 'react';
import { MyMinistrySchedulePage } from '@/features/scheduling/volunteers/components/my-ministry-schedule-page';
import { ministryScheduleSearchSchema } from '@/features/scheduling/volunteers/lib/ministry-schedule-filters';
import type { MinistryScheduleFilters } from '@/features/scheduling/volunteers/lib/ministry-schedule-filters.types';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute(
  '/app/_active-church/my-schedule/$ministryId/$cycleId',
)({
  validateSearch: (search) => ministryScheduleSearchSchema.parse(search),
  component: MyMinistryScheduleRoute,
});

function MyMinistryScheduleRoute() {
  const { ministryId, cycleId } = Route.useParams();
  const { from, ...filters } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The way back to the shift survives a filter change.
  const onFiltersChange = useCallback(
    (next: MinistryScheduleFilters) =>
      navigate({ search: { from, ...next }, replace: true }),
    [navigate, from],
  );
  return (
    <CapabilityGate
      module="scheduling"
      allow={(access) =>
        access.heldAnywhere({ permission: 'scheduling:own-schedule.view' })
      }
      refusal="not-serving"
    >
      <MyMinistrySchedulePage
        ministryId={ministryId}
        cycleId={cycleId}
        fromAssignmentId={from}
        filters={filters}
        onFiltersChange={onFiltersChange}
      />
    </CapabilityGate>
  );
}
