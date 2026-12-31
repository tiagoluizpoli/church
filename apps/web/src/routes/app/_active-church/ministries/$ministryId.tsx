import { m } from '@church/i18n/messages';
import { createFileRoute } from '@tanstack/react-router';
import { MinistryWorkspace } from '@/features/core/ministries/components/ministry-workspace';
import {
  ministryGuideSteps,
  ministryTabs,
  useMinistrySettingsEntries,
  useShowsScheduling,
} from '@/routes/app/_active-church/ministries/-ministry-sections';
import { CapabilityGate } from '@/shared/components/capability-gate';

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
  const showsScheduling = useShowsScheduling({ ministryId });
  const { modules } = useMinistrySettingsEntries({ ministryId });
  return (
    <MinistryWorkspace
      ministryId={ministryId}
      description={
        showsScheduling
          ? m.ministry_workspace_description()
          : m.ministry_workspace_description_scheduling_off()
      }
      tabs={ministryTabs({ hasModules: modules.length > 0 })}
      guideSteps={ministryGuideSteps({ showsScheduling })}
    />
  );
}
