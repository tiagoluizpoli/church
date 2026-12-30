import { m } from '@church/i18n/messages';
import { useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  ModuleNameProps,
  ModulePricesProps,
} from '@/features/core/church-settings/components/module-prices.types';
import {
  isFreeForGood,
  isFreeToday,
  isUnderLock,
  staysOn,
} from '@/features/core/church-settings/components/module-state-meaning';
import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import { RangeBar } from '@/features/core/church-settings/components/range-bar';
import { cn } from '@/lib/utils';
import { formatListPrice } from '@/shared/billing/format-list-price';
import { rangeBounds, rangeValue } from '@/shared/billing/member-range-text';
import { ToneChip } from '@/shared/components/tone-chip';
import { useTimezone } from '@/shared/hooks/use-timezone';

const priceText = (priceReais: number | null) =>
  priceReais === null
    ? m.church_modules_prices_none()
    : formatListPrice({ priceReais });

const chipOf = ({ module }: ChurchModule) => {
  const { icon, tone } = MODULE_TEXTS[module];
  return { icon, tone };
};

/** An off one says so: its price is there to compare, and is in no total. */
function ModuleName({ item }: ModuleNameProps) {
  const texts = MODULE_TEXTS[item.module];
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {texts.name()}
      {item.isOn ? null : (
        <>
          {' '}
          <Badge variant="outline">{texts.off()}</Badge>
        </>
      )}
    </span>
  );
}

/** Inside its window: every Module's price at every church size, the Church's own marked; on a narrow screen, one size at a time. */
export function ModulePrices({ modules, on, memberRange }: ModulePricesProps) {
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
  const kept = on.filter(staysOn);
  /** Null with any price missing: the sum would be a wrong number. */
  const totalAt = (size: number) =>
    on.some((item) => priceAt(size)(item) === null)
      ? null
      : kept.reduce((sum, item) => sum + (priceAt(size)(item) ?? 0), 0);
  const isUnbilled = on.some(
    (item) => isUnderLock(item) || isFreeForGood(item),
  );
  const hasTotal =
    kept.length > 1 &&
    !isUnbilled &&
    sizes.some(({ from }) => totalAt(from) !== null);
  const hasFree = kept.some((item) =>
    isFreeToday({ item, timeZone: churchTimezone }),
  );
  const totalCount = (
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
    <div className="space-y-4">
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
        <dl className="surface-subtle divide-y divide-border px-4 tabular-nums">
          {modules.map((item) => (
            <div
              key={item.module}
              className="flex items-center justify-between gap-4 py-3"
            >
              <dt className="flex items-center gap-3 font-medium">
                <ToneChip {...chipOf(item)} />
                <ModuleName item={item} />
              </dt>
              <dd
                className={
                  item.isOn ? 'font-semibold' : 'text-muted-foreground'
                }
              >
                {priceText(priceAt(shownFrom)(item))}
              </dd>
            </div>
          ))}
          {hasTotal ? (
            <div className="flex items-center justify-between gap-4 py-3 font-semibold">
              <dt>
                {m.church_modules_prices_total_label()}{' '}
                <span className="block font-normal text-muted-foreground text-xs">
                  {totalCount}
                </span>
              </dt>
              <dd className="text-base">{totalText(shownFrom)}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      <table
        aria-label={m.church_modules_prices_title()}
        className="w-full table-fixed text-sm tabular-nums max-lg:hidden"
      >
        <thead>
          <tr className="align-bottom text-muted-foreground">
            <th
              scope="row"
              className="w-52 pb-3 text-start font-normal xl:w-60"
            >
              {m.church_modules_prices_members()}
            </th>
            {sizes.map((size) => (
              <th
                key={size.from}
                scope="col"
                className={cn(
                  'space-y-1.5 whitespace-nowrap px-2 pt-3 pb-3 text-end font-normal xl:px-3',
                  isOwn(size.from) &&
                    'rounded-t-lg bg-primary/11 font-semibold text-foreground',
                )}
              >
                {isOwn(size.from) ? (
                  <>
                    <span className="block">
                      {m.church_modules_prices_own()}
                    </span>{' '}
                  </>
                ) : null}
                <RangeBar isOwn={isOwn(size.from)} />
                <span className="block">{rangeBounds(size)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {modules.map((item, at) => (
            <tr key={item.module} className="border-t">
              <th scope="row" className="py-3 pe-3 text-start font-medium">
                <span className="flex items-center gap-3">
                  <ToneChip {...chipOf(item)} />
                  <ModuleName item={item} />
                </span>
              </th>
              {sizes.map(({ from }) => (
                <td
                  key={from}
                  className={cn(
                    'px-2 py-3 text-end xl:px-3',
                    isOwn(from) && 'bg-primary/11 font-semibold text-base',
                    !item.isOn && 'font-normal text-muted-foreground',
                    isOwn(from) &&
                      !hasTotal &&
                      at === modules.length - 1 &&
                      'rounded-b-lg',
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
            <tr className="border-foreground/30 border-t-2 font-semibold">
              <th scope="row" className="py-3 pe-3 text-start">
                {m.church_modules_prices_total_label()}{' '}
                <span className="block font-normal text-muted-foreground text-xs">
                  {totalCount}
                </span>
              </th>
              {sizes.map(({ from }) => (
                <td
                  key={from}
                  className={cn(
                    'px-2 py-3 text-end xl:px-3',
                    isOwn(from) && 'rounded-b-lg bg-primary/11 text-lg',
                  )}
                >
                  {totalText(from)}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
      {sumNote ? (
        <p className="text-pretty text-muted-foreground text-sm">{sumNote}</p>
      ) : null}
    </div>
  );
}
