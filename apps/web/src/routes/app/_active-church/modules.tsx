import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import {
  BILLING_KEY,
  BILLING_PROFILE_KEY,
  BILLS_KEY,
  NEXT_BILL_KEY,
  useBilling,
  useProRatedAmounts,
} from '@/features/billing/billing-queries';
import { MissingProfileAlert } from '@/features/billing/components/missing-profile-alert';
import { ModulesOverdueAlert } from '@/features/billing/components/modules-overdue-alert';
import { NextBillPanel } from '@/features/billing/components/next-bill-panel';
import { RangeChips } from '@/features/billing/components/range-chips';
import { useChurchModules } from '@/features/core/church-settings/church-modules-queries';
import type { ModuleChange } from '@/features/core/church-settings/components/church-modules-list.types';
import { ChurchModulesPage } from '@/features/core/church-settings/components/church-modules-page';
import { moduleName } from '@/features/core/church-settings/components/module-texts';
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
      {/* Keyed by Church: another Church's Modules start with no draft. */}
      <ModulesWithNextBill key={churchId} />
    </CapabilityGate>
  );
}

/** Módulos with Billing's parts: the next Bill and the pro-rated amounts follow the draft. */
function ModulesWithNextBill() {
  const queryClient = useQueryClient();
  const { access } = useCallerCapabilities();
  const scope = useCallerCapabilitiesScope();
  const churchId = scope?.churchId ?? '';
  const userId = scope?.userId ?? '';
  const seesBills = access.can({
    permission: 'billing:bills.view',
    record: { churchId },
  });
  const [changes, setChanges] = useState<ModuleChange[]>([]);
  const proRated = useProRatedAmounts({ changes, enabled: seesBills });
  const modules = useChurchModules();
  // Início's own read: which steps are left is decided there, for who sees them there.
  const setup = useSetupProgress({
    churchId,
    userId,
    enabled:
      userId !== '' &&
      access.heldAnywhere({ permission: 'core:church-settings.view' }) !==
        null &&
      (modules.data?.modules.some(({ isOn }) => isOn) ?? false),
  });
  // `free` outlives a Courtesy that ended mid-month: only Billing says one is
  // in force. A Church with nothing free makes no extra read.
  const isFree = modules.data?.modules.some(({ free }) => free) ?? false;
  const billing = useBilling({ enabled: seesBills && isFree });

  return (
    <ChurchModulesPage
      onChanges={setChanges}
      proRated={proRated}
      setupProgress={setup.data}
      billPanel={
        seesBills ? (
          <NextBillPanel changes={changes} nameOf={moduleName} rangeIsAbove />
        ) : null
      }
      billingAlert={
        <>
          <ModulesOverdueAlert turnOnBlocked={modules.data?.turnOnBlocked} />
          {seesBills ? <MissingProfileAlert linksToBilling /> : null}
        </>
      }
      renderRange={(range) => (
        <div className="space-y-2">
          <RangeChips
            {...range}
            testIdPrefix="modules"
            courtesy={isFree ? billing.data?.courtesy : null}
          />
          <p
            className="text-pretty text-muted-foreground text-sm xl:ml-auto xl:max-w-sm xl:text-right"
            data-testid="modules-count-note"
          >
            {m.church_modules_highest_note()}
          </p>
        </div>
      )}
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
