import { m } from '@church/i18n/messages';
import { CreditCard } from 'lucide-react';
import { useId } from 'react';
import { useBillingProfile, useMemberRange } from '../billing-queries';
import type { BillingPageProps } from './billing-profile.types';
import { BillingProfilePanel } from './billing-profile-panel';
import { RangeChips } from './range-chips';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { RetryAlert } from '@/shared/components/retry-alert';

function MissingProfileAlert() {
  const titleId = useId();
  return (
    <Alert role="status" aria-labelledby={titleId} className="radius-surface">
      <CreditCard aria-hidden />
      <AlertTitle id={titleId} className="text-sm">
        {m.billing_profile_alert_title()}
      </AlertTitle>
      <AlertDescription className="text-sm">
        {m.billing_profile_alert_description()}
      </AlertDescription>
    </Alert>
  );
}

/**
 * Faturamento (spec #1551, section 10): who may see the Church's bills, the
 * Owner and Finance. Its first version: the member count and Member Range,
 * and Dados de cobrança. What the route composes from other features comes
 * last, as children.
 */
export function BillingPage({ children }: BillingPageProps) {
  const range = useMemberRange();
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
      {data && !data.saved && data.paidModuleOn ? (
        <MissingProfileAlert />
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
      {children}
    </WorkspacePage>
  );
}
