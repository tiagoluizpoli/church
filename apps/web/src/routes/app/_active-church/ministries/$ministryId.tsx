import { createFileRoute } from '@tanstack/react-router';
import { MinistryWorkspace } from '@/features/core/ministries/components/ministry-workspace';
import { useMinistryScheduling } from '@/features/scheduling/hooks/use-ministry-scheduling';
import {
  ministryGuideSteps,
  ministryTabs,
  useShownMinistryModules,
} from '@/routes/app/_active-church/ministries/-ministry-sections';
import { CapabilityGate } from '@/shared/components/capability-gate';
import { useModuleOff } from '@/shared/hooks/use-module-off';

interface MinistryPageProps {
  ministryId: string;
}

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
      <MinistryPage ministryId={ministryId} />
    </CapabilityGate>
  );
}

/** Inside the gate, so the Church's Modules are known before Scheduling is asked anything. */
function MinistryPage({ ministryId }: MinistryPageProps) {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  // Hidden only once known to be stopped: while it loads, or if the read fails, the page stays as it is.
  const scheduling = useMinistryScheduling({ ministryId }).data;
  const showsScheduling = !schedulingOff && scheduling?.state !== 'stopped';
  const showsModules = useShownMinistryModules({ ministryId }).length > 0;
  return (
    <MinistryWorkspace
      ministryId={ministryId}
      tabs={ministryTabs({ showsScheduling, showsModules })}
      guideSteps={ministryGuideSteps({ showsScheduling })}
    />
  );
}
