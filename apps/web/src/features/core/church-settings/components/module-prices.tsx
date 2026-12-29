import { m } from '@church/i18n/messages';
import { useId, useState } from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ModulePricesProps } from '@/features/core/church-settings/components/module-prices.types';
import { isInTrial } from '@/features/core/church-settings/components/module-state-meaning';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import { cn } from '@/lib/utils';
import { formatListPrice } from '@/shared/billing/format-list-price';
import {
  formatCount,
  rangeBounds,
  rangeValue,
} from '@/shared/billing/member-range-text';
import { useTimezone } from '@/shared/hooks/use-timezone';

const priceText = (priceReais: number | null) =>
  priceReais === null
    ? m.church_modules_prices_none()
    : formatListPrice({ priceReais });

/** Every Module's price at every church size, the Church's own marked; on a narrow screen, one size at a time. */
export function ModulePrices({
  modules,
  on,
  memberRange,
  memberCount,
}: ModulePricesProps) {
  const id = useId();
  const { churchTimezone } = useTimezone();
  const [chosen, setChosen] = useState<string | null>(null);
  const sizes = modules[0]?.rangePrices ?? [];
  const isOwn = (from: number) => from === memberRange.from;
  const shownFrom = Number(chosen ?? memberRange.from);
  const priceAt =
    (size: number) =>
    ({ rangePrices }: (typeof modules)[number]) =>
      rangePrices.find(({ from }) => from === size)?.priceReais ?? null;

  // What goes on being charged: on, and not on its way out.
  const kept = on.filter(({ turningOff }) => !turningOff);
  /** Null with any price missing: the sum would be a wrong number. */
  const totalAt = (size: number) =>
    on.some((item) => priceAt(size)(item) === null)
      ? null
      : kept.reduce((sum, item) => sum + (priceAt(size)(item) ?? 0), 0);
  // A locked Module is not billed, and one free with no end has no day to pay from.
  const isUnbilled = on.some(
    ({ locked, lockWaiting, free }) =>
      locked || lockWaiting || (free !== null && free.lastDay === null),
  );
  const hasTotal =
    kept.length > 1 &&
    !isUnbilled &&
    sizes.some(({ from }) => totalAt(from) !== null);
  const hasFree = kept.some(
    ({ free, trial }) =>
      free !== null || isInTrial({ trial, timeZone: churchTimezone }),
  );
  const totalLabel = (
    hasFree
      ? m.church_modules_prices_total_after_free
      : m.church_modules_prices_total
  )({ count: kept.length });
  const totalText = (size: number) => {
    const total = totalAt(size);
    return total === null
      ? m.church_modules_prices_no_total()
      : priceText(total);
  };
  const sumNote =
    hasTotal && kept.length < on.length
      ? m.church_modules_prices_sum_leaving()
      : null;
  const sizeText = (size: (typeof sizes)[number]) =>
    isOwn(size.from)
      ? m.church_modules_prices_own_size({ range: rangeValue(size) })
      : rangeValue(size);
  const shownSize = sizes.find(({ from }) => from === shownFrom);

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="surface-panel workspace-panel-lg space-y-4"
    >
      <h2 id={`${id}-title`} className="workspace-section-title">
        {m.church_modules_prices_title()}
      </h2>
      <div className="space-y-4 text-sm lg:hidden">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-size`}>{m.church_modules_prices_size()}</Label>
          <Select
            value={String(shownFrom)}
            onValueChange={(value) => setChosen(value)}
          >
            <SelectTrigger
              id={`${id}-size`}
              className="min-h-11 w-full text-sm"
            >
              <SelectValue>
                {shownSize ? sizeText(shownSize) : null}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sizes.map((size) => (
                <SelectItem
                  key={size.from}
                  value={String(size.from)}
                  className="min-h-11"
                >
                  {sizeText(size)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <dl className="divide-y divide-border tabular-nums">
          {modules.map((item) => (
            <div
              key={item.module}
              className="flex justify-between gap-4 py-2.5"
            >
              <dt>{MODULE_TEXTS[item.module].name()}</dt>
              <dd className="font-medium">
                {priceText(priceAt(shownFrom)(item))}
              </dd>
            </div>
          ))}
          {hasTotal ? (
            <div className="flex justify-between gap-4 py-2.5 font-semibold">
              <dt>{totalLabel}</dt>
              <dd>{totalText(shownFrom)}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      <table
        aria-labelledby={`${id}-title`}
        className="w-full text-sm tabular-nums max-lg:hidden"
      >
        <thead>
          <tr className="align-bottom text-muted-foreground">
            <th scope="row" className="pb-2 text-start font-normal">
              {m.church_modules_prices_members()}
            </th>
            {sizes.map((size) => (
              <th
                key={size.from}
                scope="col"
                className={cn(
                  'px-3 pt-2 pb-2 text-end font-normal',
                  isOwn(size.from) &&
                    'rounded-t-md bg-primary/11 text-foreground',
                )}
              >
                {isOwn(size.from) ? (
                  <>
                    <span className="block font-semibold">
                      {m.church_modules_prices_own()}
                    </span>{' '}
                  </>
                ) : null}
                {rangeBounds(size)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {modules.map((item) => (
            <tr key={item.module} className="border-t">
              <th scope="row" className="py-2 pe-3 text-start font-medium">
                {MODULE_TEXTS[item.module].name()}
              </th>
              {sizes.map(({ from }) => (
                <td
                  key={from}
                  className={cn(
                    'px-3 py-2 text-end',
                    isOwn(from) && 'bg-primary/11 font-semibold',
                  )}
                >
                  {priceText(priceAt(from)(item))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {hasTotal ? (
          <tfoot>
            <tr className="border-foreground/30 border-t font-semibold">
              <th scope="row" className="py-2 pe-3 text-start">
                {totalLabel}
              </th>
              {sizes.map(({ from }) => (
                <td
                  key={from}
                  className={cn(
                    'px-3 py-2 text-end',
                    isOwn(from) && 'bg-primary/11',
                  )}
                >
                  {totalText(from)}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
      <p className="text-pretty text-muted-foreground text-sm">
        {m.church_modules_prices_count({ count: formatCount(memberCount) })}
        {sumNote ? ` ${sumNote}` : null}
      </p>
    </section>
  );
}
