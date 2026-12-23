import { m } from '@church/i18n/messages';
import {
  useBilling,
  useBillingProfile,
  useMemberRange,
} from '../billing-queries';
import type { BillingPageProps } from './billing-profile.types';
import { BillingProfilePanel } from './billing-profile-panel';
import { CurrentBillPanel } from './current-bill-panel';
import { MissingProfileAlert } from './missing-profile-alert';
import { NextBillPanel } from './next-bill-panel';
import { PastBillsPanel } from './past-bills-panel';
import { RangeAlerts } from './range-alerts';
import { RangeChips } from './range-chips';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { RetryAlert } from '@/shared/components/retry-alert';

const NO_CHANGES: [] = [];

/**
 * Faturamento (spec #1551, section 10): who may see the Church's bills, the
 * Owner and Finance. The member count and Member Range, the alerts that need
 * attention, Fatura atual beside Próxima fatura, Forma de pagamento, Dados de
 * cobrança and Faturas anteriores. What the route composes from other
 * features comes last, as children.
 */
export function BillingPage({ nameOf, children }: BillingPageProps) {
  const range = useMemberRange();
  const billing = useBilling();
  const profile = useBillingProfile();
  const { data } = profile;

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={m.nav_billing()}
        description={m.billing_description()}
        autoFocusTitle
      >
        {range.data ? (
          <RangeChips {...range.data} testIdPrefix="billing" />
        ) : null}
      </WorkspaceIntroPanel>
      <MissingProfileAlert />
      {billing.data ? <RangeAlerts alerts={billing.data.alerts} /> : null}
      {/* Placed as on Módulos: the Bill wide, the next one beside it, below it on a phone. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,48rem)_minmax(18rem,24rem)]">
        {billing.data ? (
          <CurrentBillPanel bill={billing.data.currentBill} nameOf={nameOf} />
        ) : billing.isError ? (
          <RetryAlert
            message={m.billing_current_load_error()}
            testId="billing-error"
            onRetry={() => void billing.refetch()}
            disabled={billing.isFetching}
          />
        ) : (
          <Pending label={m.billing_current_loading()}>
            <Skeleton className="h-40 w-full" />
          </Pending>
        )}
        <NextBillPanel changes={NO_CHANGES} nameOf={nameOf} />
      </div>
      {billing.data ? (
        <section
          aria-label={m.billing_method_title()}
          className="surface-panel max-w-3xl space-y-1 p-4"
          data-testid="payment-method"
        >
          <h2 className="font-semibold text-lg">{m.billing_method_title()}</h2>
          <p className="text-pretty text-sm">{m.billing_method_monthly()}</p>
        </section>
      ) : null}
      <div className="max-w-3xl">
        {data ? (
          <BillingProfilePanel profile={data} />
        ) : profile.isError ? (
          <RetryAlert
            message={m.billing_profile_load_error()}
            testId="billing-profile-error"
            onRetry={() => void profile.refetch()}
            disabled={profile.isFetching}
          />
        ) : (
          <Skeleton className="h-40 w-full" />
        )}
      </div>
      <PastBillsPanel nameOf={nameOf} />
      {children}
    </WorkspacePage>
  );
}
