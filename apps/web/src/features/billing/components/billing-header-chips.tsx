import { m } from '@church/i18n/messages';
import { courtesyDay } from './courtesy-day';
import { HeaderStatChip } from '@/components/header-stat-chip';
import type { BillingHeaderChipsProps } from '@/features/billing/components/billing-header-chips.types';
import { formatCount, rangeValue } from '@/shared/billing/member-range-text';

/** What prices the Church, and how many of all its Bills are unpaid: each label is clear alone. */
export function BillingHeaderChips({
  range,
  billing,
}: BillingHeaderChipsProps) {
  const courtesy = billing?.courtesy;
  return (
    <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
      {range ? (
        <>
          <HeaderStatChip
            testId="billing-range-chip"
            label={m.billing_range_chip()}
            value={rangeValue(range.memberRange)}
          />
          <HeaderStatChip
            testId="billing-count-chip"
            label={m.billing_count_chip()}
            value={formatCount(range.memberCount)}
            valueClassName="tabular-nums"
          />
        </>
      ) : null}
      {billing ? (
        <>
          <HeaderStatChip
            testId="billing-open-chip"
            label={m.billing_open_chip()}
            value={billing.billCounts.open}
            valueClassName="tabular-nums"
          />
          <HeaderStatChip
            testId="billing-overdue-chip"
            label={m.billing_overdue_chip()}
            value={billing.billCounts.overdue}
            valueClassName="tabular-nums"
          />
        </>
      ) : null}
      {courtesy ? (
        <HeaderStatChip
          testId="billing-courtesy-chip"
          label={
            courtesy.until
              ? m.billing_courtesy_chip_until()
              : m.billing_courtesy_chip()
          }
          value={courtesy.until ? courtesyDay(courtesy.until) : undefined}
        />
      ) : null}
    </div>
  );
}
