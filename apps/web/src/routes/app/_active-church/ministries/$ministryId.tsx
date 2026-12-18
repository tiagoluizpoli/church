import { createFileRoute } from '@tanstack/react-router';
import { MinistryWorkspace } from '@/features/core/ministries/components/ministry-workspace';
import { useMinistryScheduling } from '@/features/scheduling/hooks/use-ministry-scheduling';
import {
  ministryGuideSteps,
  ministryTabs,
} from '@/routes/app/_active-church/ministries/-ministry-sections';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId',
)({
  component: MinistryWorkspaceRoute,
});

function MinistryWorkspaceRoute() {
  const { ministryId } = Route.useParams();
  // Hidden only once known to be stopped: while it loads, or if the read fails, the page stays as it is.
  const scheduling = useMinistryScheduling({ ministryId }).data;
  const showsScheduling = scheduling?.state !== 'stopped';
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'core:ministries.view' })
      }
      refusal="no-access"
    >
      <MinistryWorkspace
        ministryId={ministryId}
        tabs={ministryTabs({ showsScheduling })}
        guideSteps={ministryGuideSteps({ showsScheduling })}
      />
    </CapabilityGate>
  );
}
