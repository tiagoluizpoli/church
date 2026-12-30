import { m } from '@church/i18n/messages';
import { HeaderStatChip } from '@/components/header-stat-chip';
import type { ModulesStatsProps } from '@/features/core/church-settings/components/church-modules-stats.types';
import {
  isFreeForGood,
  isFreeToday,
  isUnderLock,
  staysOn,
} from '@/features/core/church-settings/components/module-state-meaning';
import { formatListPrice } from '@/shared/billing/format-list-price';
import { rangeValue } from '@/shared/billing/member-range-text';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** The header's chips: how many are on, what they cost a month and the Range that prices them. */
export function ModulesStats({ modules, memberRange }: ModulesStatsProps) {
  const { churchTimezone } = useTimezone();
  const on = modules.filter(({ isOn }) => isOn);
  // As in the prices window: what is turning off is left out, and nothing is added up under a Lock, which bills nothing.
  const kept = on.filter(staysOn);
  // What is free with no end costs nothing; with any other price missing, the sum would be a wrong number.
  const paid = kept.filter((item) => !isFreeForGood(item));
  const hasPrices =
    !on.some(isUnderLock) &&
    (kept.length > 0 || on.length === 0) &&
    paid.every(({ listPriceReais }) => listPriceReais !== null) &&
    modules.some(({ listPriceReais }) => listPriceReais !== null);
  const monthlyTotal = paid.reduce(
    (sum, { listPriceReais }) => sum + (listPriceReais ?? 0),
    0,
  );
  const price = formatListPrice({ priceReais: monthlyTotal });
  const isFreeNow = paid.some((item) =>
    isFreeToday({ item, timeZone: churchTimezone }),
  );
  return (
    <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
      <HeaderStatChip
        testId="church-modules-stat-on"
        label={m.church_modules_stat_on()}
        value={m.church_modules_stat_on_value({
          on: on.length,
          count: modules.length,
        })}
        valueClassName="tabular-nums"
      />
      {hasPrices ? (
        <HeaderStatChip
          testId="church-modules-stat-price"
          label={
            isFreeNow
              ? m.church_modules_stat_price_after_free()
              : m.church_modules_stat_price()
          }
          value={
            isFreeNow ? m.church_modules_price_per_month({ price }) : price
          }
          valueClassName="tabular-nums"
        />
      ) : null}
      <HeaderStatChip
        testId="church-modules-stat-range"
        label={m.church_modules_range_title()}
        value={rangeValue(memberRange)}
        valueClassName="tabular-nums"
      />
    </div>
  );
}
