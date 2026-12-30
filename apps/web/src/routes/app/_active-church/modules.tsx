import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import {
  BILLING_KEY,
  BILLING_PROFILE_KEY,
  BILLS_KEY,
  NEXT_BILL_KEY,
  useBilling,
  useBillingProfile,
  useChangedBill,
} from '@/features/billing/billing-queries';
import { ChangedBillFacts } from '@/features/billing/components/changed-bill-facts';
import { MissingProfileAlert } from '@/features/billing/components/missing-profile-alert';
import { ModulesOverdueAlert } from '@/features/billing/components/modules-overdue-alert';
import { useChurchModules } from '@/features/core/church-settings/church-modules-queries';
import { ChurchModulesPage } from '@/features/core/church-settings/components/church-modules-page';
import type { AskedChange } from '@/features/core/church-settings/components/module-change-window.types';
import { useSetupProgress } from '@/features/core/home/components/church-section';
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
      {/* Keyed by Church: another Church's Modules open with no window. */}
      <ModulesWithBilling key={churchId} />
    </CapabilityGate>
  );
}

/** Módulos with Billing's parts: its alerts, and the asked change's amounts in the confirm window. */
function ModulesWithBilling() {
  const queryClient = useQueryClient();
  const { access, modulesOn = [] } = useCallerCapabilities();
  const scope = useCallerCapabilitiesScope();
  const churchId = scope?.churchId ?? '';
  const userId = scope?.userId ?? '';
  const seesBills = access.can({
    permission: 'billing:bills.view',
    record: { churchId },
  });
  const [asked, setAsked] = useState<AskedChange | null>(null);
  const modules = useChurchModules();
  // A Module with no price has no amount to show, and can still be turned off.
  const isPriced = modules.data?.modules.some(
    ({ module, listPriceReais }) =>
      module === asked?.change.module && listPriceReais !== null,
  );
  const changedBill = useChangedBill({
    change: asked?.change,
    enabled: seesBills && isPriced === true && asked?.isOpen === true,
  });
  const { data: billing } = useBilling({ enabled: seesBills });
  // Whether its alert comes; one failed try is enough to stop waiting.
  const profile = useBillingProfile({ enabled: seesBills });
  const isAlertKnown =
    !seesBills || !profile.isPending || profile.failureCount > 0;
  // Início's own read: which steps are left is decided there, for who sees them there.
  const setup = useSetupProgress({
    churchId,
    userId,
    enabled:
      userId !== '' &&
      access.heldAnywhere({ permission: 'core:church-settings.view' }) !==
        null &&
      modulesOn.length > 0,
  });

  return (
    <ChurchModulesPage
      seesBills={seesBills}
      bills={
        seesBills && billing
          ? {
              ...billing.billCounts,
              isMonthPaid:
                billing.currentBill?.standing === 'paid' &&
                billing.currentBill.lines.some(
                  ({ module, kind }) =>
                    module === asked?.change.module && kind === 'full',
                ),
            }
          : null
      }
      asked={asked}
      onAsked={setAsked}
      payment={
        seesBills && isPriced
          ? {
              facts: <ChangedBillFacts bill={changedBill} />,
              isReady: changedBill.status === 'ready',
              proRatedCentavos: changedBill.proRatedCentavos,
            }
          : null
      }
      setupProgress={setup.data}
      isAlertKnown={isAlertKnown}
      billingAlert={
        <>
          <ModulesOverdueAlert turnOnBlocked={modules.data?.turnOnBlocked} />
          {seesBills ? <MissingProfileAlert linksToBilling /> : null}
        </>
      }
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
