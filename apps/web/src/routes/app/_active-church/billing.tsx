import { createFileRoute } from '@tanstack/react-router';
import { useId } from 'react';
import { useNextBill } from '@/features/billing/billing-queries';
import { BillingPage } from '@/features/billing/components/billing-page';
import { ModuleRange } from '@/features/core/church-settings/components/module-range';
import {
  isKnown,
  moduleName,
} from '@/features/core/church-settings/components/module-texts';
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
      <BillingPage
        key={churchId}
        nameOf={moduleName}
        priceRange={<PriceRange />}
      >
        <FinanceDropPanel />
      </BillingPage>
    </CapabilityGate>
  );
}

/** Módulos' Faixa de preço from the next Bill's own read: Finance alone can't open Módulos. */
function PriceRange() {
  const reasonId = useId();
  const { data } = useNextBill({ changes: [], enabled: true });
  if (!data) return null;
  const { listPrices, memberRange, memberCount } = data;
  const priced = listPrices.flatMap(({ module, ...item }) =>
    isKnown(module) &&
    item.rangePrices.some(({ priceReais }) => priceReais !== null)
      ? [{ ...item, module }]
      : [],
  );
  if (priced.length === 0) return null;
  // No total row: what comes to be paid is Próxima fatura's to say.
  return (
    <ModuleRange
      modules={priced}
      on={[]}
      memberRange={memberRange}
      memberCount={memberCount}
      reasonId={reasonId}
    />
  );
}
