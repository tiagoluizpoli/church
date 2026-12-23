import { m } from '@church/i18n/messages';
import { HeaderStatChip } from '@/components/header-stat-chip';
import type { RangeChipsProps } from '@/features/billing/components/range-chips.types';
import { formatCount, rangeValue } from '@/shared/billing/member-range-text';

/** The Member Range that prices the Church, and this month's highest member count that sets it. */
export function RangeChips({
  memberCount,
  memberRange,
  testIdPrefix,
}: RangeChipsProps) {
  return (
    <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
      <HeaderStatChip
        testId={`${testIdPrefix}-range-chip`}
        label={m.church_modules_range_label()}
        value={rangeValue(memberRange)}
      />
      <HeaderStatChip
        testId={`${testIdPrefix}-count-chip`}
        label={m.church_modules_highest_label()}
        value={formatCount(memberCount)}
        valueClassName="tabular-nums"
      />
    </div>
  );
}
