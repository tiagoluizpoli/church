import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { MyMinistrySchedulePage } from '@/features/volunteers/components/my-ministry-schedule-page';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute(
  '/app/_active-church/my-schedule/$ministryId/$cycleId',
)({
  // `from`: the Assignment the Volunteer opened this from, for the way back.
  validateSearch: (search) =>
    z.object({ from: z.uuid().optional().catch(undefined) }).parse(search),
  component: MyMinistryScheduleRoute,
});

function MyMinistryScheduleRoute() {
  const { ministryId, cycleId } = Route.useParams();
  const { from } = Route.useSearch();
  return (
    <CapabilityGate
      allow={({ hasVolunteerMembership }) => hasVolunteerMembership}
      refusal="not-serving"
    >
      <MyMinistrySchedulePage
        ministryId={ministryId}
        cycleId={cycleId}
        fromAssignmentId={from}
      />
    </CapabilityGate>
  );
}
