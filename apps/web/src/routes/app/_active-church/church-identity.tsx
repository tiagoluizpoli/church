import { createFileRoute } from '@tanstack/react-router';
import { ChurchSettingsPage } from '@/features/core/church-settings/components/church-settings-page';
import { CapabilityGate } from '@/shared/components/capability-gate';

// Church Identity's web route (#1430). The feature folder, its components and
// the `/church-settings` API keep their identifiers (spec #1424).
export const Route = createFileRoute('/app/_active-church/church-identity')({
  component: ChurchIdentityRoute,
});

function ChurchIdentityRoute() {
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'core:church-settings.view' })
      }
      refusal="no-access"
    >
      <ChurchSettingsPage />
    </CapabilityGate>
  );
}
