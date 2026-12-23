import { createFileRoute } from '@tanstack/react-router';
import { BillingPage } from '@/features/billing/components/billing-page';
import { moduleName } from '@/features/core/church-settings/components/church-modules-page';
import { FinanceDropPanel } from '@/features/core/people/components/finance-drop-panel';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute('/app/_active-church/billing')({
  component: BillingRoute,
});

function BillingRoute() {
  const { churchId } = Route.useRouteContext();
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'billing:bills.view' })
      }
      refusal="no-access"
    >
      {/* Keyed by Church: another Church's profile never shows in its dialog. */}
      <BillingPage key={churchId} nameOf={moduleName}>
        <FinanceDropPanel />
      </BillingPage>
    </CapabilityGate>
  );
}
