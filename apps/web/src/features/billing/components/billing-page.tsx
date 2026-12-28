import { m } from '@church/i18n/messages';
import {
  useBilling,
  useBillingProfile,
  useMemberRange,
} from '../billing-queries';
import { BillingHeaderChips } from './billing-header-chips';
import type { BillingPageProps } from './billing-profile.types';
import { BillingProfilePanel } from './billing-profile-panel';
import { CourtesyEndingAlert } from './courtesy-ending-alert';
import { CurrentBillPanel } from './current-bill-panel';
import { MissingProfileAlert } from './missing-profile-alert';
import { NextBillPanel } from './next-bill-panel';
import { OverdueSection } from './overdue-section';
import { PastBillsPanel } from './past-bills-panel';
import { PaymentMethodPanel } from './payment-method-panel';
import { RangeAlerts } from './range-alerts';
import { TitledPanel } from './titled-panel';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { RetryAlert } from '@/shared/components/retry-alert';

/**
 * Faturamento (spec #1551, section 10): who may see the Church's bills, the
 * Owner and Finance. The Member Range, member count and Bill counts, the
 * alerts that need attention, Fatura atual and Dados de cobrança beside
 * Próxima fatura and Forma de pagamento, then Faturas anteriores. What the route composes from other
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
        aside={<BillingHeaderChips range={range.data} billing={billing.data} />}
      />
      <OverdueSection />
      {/* A Bill with no payer asks for them itself, in Fatura atual. */}
      {billing.isPending ||
      billing.data?.currentBill?.standing === 'no-payer' ? null : (
        <MissingProfileAlert />
      )}
      {/* It says the Bills come back: untrue while billing is off (#1912). */}
      {!billing.data?.isBillingOff &&
      billing.data?.courtesy?.endingNoticeSent &&
      billing.data.courtesy.until ? (
        <CourtesyEndingAlert until={billing.data.courtesy.until} />
      ) : null}
      {billing.data ? (
        <RangeAlerts alerts={billing.data.alerts} nameOf={nameOf} />
      ) : null}
      {/* Placed by grid: on a phone the source order, from lg two stacks, so no hole opens beside a short panel. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
        {billing.data ? (
          <CurrentBillPanel
            bill={billing.data.currentBill}
            isBillingOff={billing.data.isBillingOff}
            showsServiceInvoices={billing.data.showsServiceInvoices}
            nameOf={nameOf}
          />
        ) : (
          <TitledPanel title={m.billing_current_title()}>
            {billing.isError ? (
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
          </TitledPanel>
        )}
        <div className="space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <NextBillPanel nameOf={nameOf} />
          {billing.data ? <PaymentMethodPanel billing={billing.data} /> : null}
        </div>
        <div>
          {data ? (
            <BillingProfilePanel profile={data} />
          ) : (
            <TitledPanel title={m.billing_profile_title()}>
              {profile.isError ? (
                <RetryAlert
                  message={m.billing_profile_load_error()}
                  testId="billing-profile-error"
                  onRetry={() => void profile.refetch()}
                  disabled={profile.isFetching}
                />
              ) : (
                <Skeleton className="h-40 w-full" />
              )}
            </TitledPanel>
          )}
        </div>
      </div>
      <PastBillsPanel nameOf={nameOf} />
      {children}
    </WorkspacePage>
  );
}
