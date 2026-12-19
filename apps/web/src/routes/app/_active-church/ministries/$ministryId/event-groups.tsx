import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { EventGroupsEditor } from '@/features/scheduling/components/event-groups-editor';
import { ModuleGate } from '@/shared/components/module-gate';

/** `cycleId`: the Schedule whose export dialog led here, to link back to. */
const eventGroupsSearchSchema = z.object({
  cycleId: z.string().optional().catch(undefined),
});

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/event-groups',
)({
  validateSearch: eventGroupsSearchSchema,
  component: MinistryEventGroupsRoute,
});

function MinistryEventGroupsRoute() {
  const { ministryId } = Route.useParams();
  const { cycleId } = Route.useSearch();
  return (
    <ModuleGate module="scheduling" placement="section">
      <EventGroupsEditor ministryId={ministryId} cycleId={cycleId} />
    </ModuleGate>
  );
}
