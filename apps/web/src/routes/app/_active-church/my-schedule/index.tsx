import { createFileRoute } from '@tanstack/react-router';
import { useCallback } from 'react';
import { MySchedulePage } from '@/features/scheduling/volunteers/components/my-schedule-page';
import { myScheduleSearchSchema } from '@/features/scheduling/volunteers/lib/my-schedule-filters';
import type { MyScheduleFilters } from '@/features/scheduling/volunteers/lib/my-schedule-filters.types';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute('/app/_active-church/my-schedule/')({
  validateSearch: (search) => myScheduleSearchSchema.parse(search),
  component: MyScheduleRoute,
});

function MyScheduleRoute() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const onFiltersChange = useCallback(
    (next: MyScheduleFilters) => navigate({ search: next, replace: true }),
    [navigate],
  );
  return (
    <CapabilityGate
      module="scheduling"
      allow={(access) =>
        access.heldAnywhere({ permission: 'scheduling:own-schedule.view' })
      }
      refusal="not-serving"
    >
      <MySchedulePage filters={filters} onFiltersChange={onFiltersChange} />
    </CapabilityGate>
  );
}
