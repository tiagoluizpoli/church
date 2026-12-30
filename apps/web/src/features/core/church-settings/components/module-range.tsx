import { m } from '@church/i18n/messages';
import { useId, useState } from 'react';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { RowViewAction } from '@/components/row-actions';
import { ModulePrices } from '@/features/core/church-settings/components/module-prices';
import type { ModuleRangeProps } from '@/features/core/church-settings/components/module-range.types';
import { cn } from '@/lib/utils';
import {
  formatCount,
  rangeBounds,
  rangeText,
} from '@/shared/billing/member-range-text';

/** Where the Church stands among the Member Ranges: to read, never to press. The eye opens every price. */
export function ModuleRange({
  reasonId,
  memberCount,
  ...prices
}: ModuleRangeProps) {
  const { modules, memberRange } = prices;
  const titleId = useId();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id={titleId} className="workspace-section-title">
            {m.church_modules_range_title()}
          </h2>
          <p className="text-muted-foreground text-sm tabular-nums">
            {memberCount === 1
              ? m.church_modules_range_members_one()
              : m.church_modules_range_members({
                  count: formatCount(memberCount),
                })}
          </p>
          <p id={reasonId} className="sr-only">
            {m.church_modules_prices_reason({ range: rangeText(memberRange) })}
          </p>
        </div>
        <RowViewAction
          label={m.church_modules_range_view()}
          render={<button type="button" onClick={() => setIsOpen(true)} />}
        />
      </div>
      <ol className="grid grid-cols-3 gap-x-2 gap-y-3 text-xs tabular-nums">
        {(modules[0]?.rangePrices ?? []).map((size) => {
          const isOwn = size.from === memberRange.from;
          return (
            <li
              key={size.from}
              aria-current={isOwn ? 'true' : undefined}
              className={cn(
                'space-y-1.5',
                isOwn ? 'font-semibold' : 'text-muted-foreground',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'block h-1.5 rounded-full',
                  isOwn ? 'bg-primary' : 'bg-primary/12',
                )}
              />
              <span className="block">{rangeBounds(size)}</span>
            </li>
          );
        })}
      </ol>
      <ResponsiveFormSurface
        open={isOpen}
        wide
        onOpenChange={setIsOpen}
        title={m.church_modules_prices_title()}
        description={m.church_modules_prices_count({
          count: formatCount(memberCount),
        })}
        data-testid="module-prices-window"
      >
        <ModulePrices {...prices} />
      </ResponsiveFormSurface>
    </section>
  );
}
