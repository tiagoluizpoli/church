import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { MinistrySchedulingSettings } from '@/features/scheduling/components/ministry-scheduling-settings';
import { SchedulingSettingsGate } from '@/routes/app/_active-church/ministries/-scheduling-settings-gate';

/** `cycleId`: the Schedule whose export dialog led here, to link back to. */
const schedulingSettingsSearchSchema = z.object({
  cycleId: z.string().optional().catch(undefined),
});

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/settings/scheduling',
)({
  validateSearch: schedulingSettingsSearchSchema,
  component: MinistrySchedulingRoute,
});

function MinistrySchedulingRoute() {
  const { ministryId } = Route.useParams();
  const { cycleId } = Route.useSearch();
  return (
    <SchedulingSettingsGate ministryId={ministryId}>
      <MinistrySchedulingSettings ministryId={ministryId} cycleId={cycleId} />
    </SchedulingSettingsGate>
  );
}
