import { createFileRoute } from '@tanstack/react-router';
import { ChurchModulesPage } from '@/features/core/church-settings/components/church-modules-page';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute('/app/_active-church/modules')({
  component: ChurchModulesRoute,
});

function ChurchModulesRoute() {
  const { churchId } = Route.useRouteContext();
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'core:modules.view' })
      }
      refusal="no-access"
    >
      {/* Keyed by Church: another Church's Modules start with no draft. */}
      <ChurchModulesPage key={churchId} />
    </CapabilityGate>
  );
}
