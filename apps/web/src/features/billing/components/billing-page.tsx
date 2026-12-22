import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { CreditCard } from 'lucide-react';
import { useId } from 'react';
import { useBillingProfile, useMemberRange } from '../billing-queries';
import type { MemberRangeTextInput } from './billing-profile.types';
import { BillingProfilePanel } from './billing-profile-panel';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { RetryAlert } from '@/shared/components/retry-alert';

const formatCount = (count: number) =>
  new Intl.NumberFormat(getLocale()).format(count);

/** "Maior número de membros este mês: 212 · faixa de 151 a 500 membros". */
function memberRangeText({ memberCount, memberRange }: MemberRangeTextInput) {
  const { from, upTo } = memberRange;
  const range =
    upTo === null
      ? m.church_modules_range_last({ above: formatCount(from - 1) })
      : from === 0
        ? m.church_modules_range_first({ upTo: formatCount(upTo) })
        : m.church_modules_range_between({
            from: formatCount(from),
            upTo: formatCount(upTo),
          });
  return m.church_modules_count_and_range({
    members: m.church_modules_highest_count({
      count: formatCount(memberCount),
    }),
    range,
  });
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
 * and Dados de cobrança.
 */
export function BillingPage() {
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
          <p className="font-medium text-sm tabular-nums">
            {memberRangeText(range.data)}
          </p>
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
    </WorkspacePage>
  );
}
