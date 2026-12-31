import { m } from '@church/i18n/messages';
import { useEffect, useState } from 'react';
import {
  useBilling,
  useBillingProfile,
  useMemberRange,
} from '../billing-queries';
import { useBillingStanding } from '../billing-standing';
import { BillingHeaderChips } from './billing-header-chips';
import type { BillingPageProps } from './billing-profile.types';
import { asksForProfile } from './billing-profile-form';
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

/** The longest the page waits to land at once. */
const STALL_AFTER_MS = 5_000;

/**
 * Faturamento (spec #1551, section 10): who may see the Church's bills, the
 * Owner and Finance. The Member Range, member count and Bill counts, the
 * alerts that need attention, Fatura atual and Dados de cobrança beside
 * Próxima fatura and Faixa de preço, then Faturas anteriores. What the route
 * composes from other features comes last, as children.
 */
export function BillingPage({
  nameOf,
  priceRange,
  children,
}: BillingPageProps) {
  const range = useMemberRange();
  const billing = useBilling();
  const profile = useBillingProfile();
  const standing = useBillingStanding();
  const [isStalled, setIsStalled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsStalled(true), STALL_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  const { data } = profile;
  const currentStanding = billing.data?.currentBill?.standing;
  // A late one reads Atrasada; the alert's Pagar agora asks for the details.
  const isCurrentUnpayable =
    currentStanding === 'no-payer' ||
    (currentStanding === 'overdue' && data?.saved === false);
  const isProfileAsked =
    isCurrentUnpayable || (data ? asksForProfile(data) : false);

  // Everything lands at once: one part after another would push the page down.
  // One failed try, or five seconds, is enough to stop waiting: that part
  // speaks for itself, and a read that never answers can't hide Pagar agora. The
  // history sits below the rest and moves nothing, so it isn't waited for.
  const isLanding =
    !isStalled &&
    [range, billing, profile, standing].some(
      ({ isLoading, isFetched, failureCount }) =>
        isLoading && !isFetched && failureCount === 0,
    );

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={m.nav_billing()}
        description={m.billing_description()}
        autoFocusTitle
        aside={
          isLanding ? undefined : (
            <BillingHeaderChips range={range.data} billing={billing.data} />
          )
        }
      />
      {isLanding ? (
        <Pending
          label={m.billing_current_loading()}
          className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"
        >
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-96 w-full" />
        </Pending>
      ) : null}
      {/* Mounted from the start, so every part asks at once. */}
      <div className={isLanding ? 'hidden' : 'contents'}>
        <OverdueSection />
        {/* A Bill with no payer asks for them itself, in Fatura atual or, late, in its alert. */}
        {billing.isPending || isCurrentUnpayable ? null : (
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
        {/* Two rows of two that end together; on a phone the same order, stacked. */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {billing.data ? (
            <CurrentBillPanel
              bill={billing.data.currentBill}
              hasUnpaidBills={
                billing.data.billCounts.open + billing.data.billCounts.overdue >
                0
              }
              isBillingOff={billing.data.isBillingOff}
              isPixAutomatic={billing.data.paymentMethod === 'pix-automatic'}
              lacksPayer={isCurrentUnpayable}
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
          <NextBillPanel nameOf={nameOf} />
          <div className="grid">
            {data ? (
              <BillingProfilePanel
                profile={data}
                isAskedAbove={isProfileAsked}
              />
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
          <div className="flex flex-col gap-4 *:grow">
            {priceRange}
            {billing.data ? (
              <PaymentMethodPanel billing={billing.data} />
            ) : null}
          </div>
        </div>
        <PastBillsPanel nameOf={nameOf} />
        {children}
      </div>
    </WorkspacePage>
  );
}
