import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { CreditCard } from 'lucide-react';
import { useId } from 'react';
import { useBillingProfile, useMemberRange } from '../billing-queries';
import type {
  BillingPageProps,
  MemberRangeTextInput,
} from './billing-profile.types';
import { BillingProfilePanel } from './billing-profile-panel';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { RetryAlert } from '@/shared/components/retry-alert';

const formatCount = (count: number) =>
  new Intl.NumberFormat(getLocale()).format(count);

/** "151 a 500 membros", as the Módulos range chip reads. */
function rangeValue({ from, upTo }: MemberRangeTextInput['memberRange']) {
  if (upTo === null) {
    return m.church_modules_range_value_last({ above: formatCount(from - 1) });
  }
  return from === 0
    ? m.church_modules_range_value_first({ upTo: formatCount(upTo) })
    : m.church_modules_range_value_between({
        from: formatCount(from),
        upTo: formatCount(upTo),
      });
}

/** The Member Range and this month's highest member count, as Módulos shows them (#1768). */
function RangeChips({ memberCount, memberRange }: MemberRangeTextInput) {
  return (
    <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
      <HeaderStatChip
        testId="billing-range-chip"
        label={m.church_modules_range_label()}
        value={rangeValue(memberRange)}
      />
      <HeaderStatChip
        testId="billing-count-chip"
        label={m.church_modules_highest_label()}
        value={formatCount(memberCount)}
        valueClassName="tabular-nums"
      />
    </div>
  );
}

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
        {range.data ? <RangeChips {...range.data} /> : null}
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
