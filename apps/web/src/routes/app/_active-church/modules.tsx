import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import {
  BILLING_KEY,
  BILLING_PROFILE_KEY,
  BILLS_KEY,
  NEXT_BILL_KEY,
  useProRatedAmounts,
} from '@/features/billing/billing-queries';
import { MissingProfileAlert } from '@/features/billing/components/missing-profile-alert';
import { NextBillPanel } from '@/features/billing/components/next-bill-panel';
import { RangeChips } from '@/features/billing/components/range-chips';
import {
  ChurchModulesPage,
  moduleName,
} from '@/features/core/church-settings/components/church-modules-page';
import type { ModuleChange } from '@/features/core/church-settings/components/church-modules-page.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { CapabilityGate } from '@/shared/components/capability-gate';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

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
      <ModulesWithNextBill key={churchId} />
    </CapabilityGate>
  );
}

/** Módulos with Billing's parts: the next Bill and the pro-rated amounts follow the draft. */
function ModulesWithNextBill() {
  const queryClient = useQueryClient();
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const seesBills = access.can({
    permission: 'billing:bills.view',
    record: { churchId },
  });
  const [changes, setChanges] = useState<ModuleChange[]>([]);
  const proRated = useProRatedAmounts({ changes, enabled: seesBills });

  return (
    <ChurchModulesPage
      onChanges={setChanges}
      proRated={proRated}
      billPanel={
        seesBills ? (
          <NextBillPanel changes={changes} nameOf={moduleName} />
        ) : null
      }
      billingAlert={seesBills ? <MissingProfileAlert linksToBilling /> : null}
      renderRange={(range) => <RangeChips {...range} testIdPrefix="modules" />}
      onModulesChanged={() => {
        // The alert, Fatura atual and past Bills follow the Modules too.
        for (const queryKey of [
          NEXT_BILL_KEY,
          BILLING_PROFILE_KEY,
          BILLING_KEY,
          BILLS_KEY,
        ]) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }}
    />
  );
}
