import { createFileRoute } from '@tanstack/react-router';
import { MinistryWorkspace } from '@/features/core/ministries/components/ministry-workspace';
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
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'core:ministries.view' })
      }
      refusal="no-access"
    >
      <MinistryWorkspace
        ministryId={ministryId}
        tabs={ministryTabs}
        guideSteps={ministryGuideSteps}
      />
    </CapabilityGate>
  );
}
