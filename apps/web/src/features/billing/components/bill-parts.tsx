import { m } from '@church/i18n/messages';
import { billLineText } from './bill-text';
import type { BillPartsProps } from './bills.types';
import { formatCentavos } from '@/shared/billing/format-centavos';

/** What a Bill charges line by line, its total, and why a forgiven one costs nothing. */
export function BillParts({ bill, nameOf, showsTotal = true }: BillPartsProps) {
  return (
    <>
      {bill.lines.length > 0 ? (
        <ul className="divide-y divide-border">
          {bill.lines.map((line) => (
            <li
              key={`${line.module}-${line.kind}`}
              className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="font-medium text-sm">{nameOf(line.module)}</p>
                <p className="text-muted-foreground text-sm">
                  {billLineText({ line })}
                </p>
              </div>
              <span className="shrink-0 font-medium text-sm tabular-nums">
                {formatCentavos({ centavos: line.amountCentavos })}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {showsTotal ? (
        <div className="flex items-baseline justify-between gap-3 border-t pt-3">
          <span className="font-semibold text-base">{m.next_bill_total()}</span>
          <span className="font-semibold text-lg tabular-nums">
            {formatCentavos({ centavos: bill.totalCentavos })}
          </span>
        </div>
      ) : null}
      {bill.forgivenReason ? (
        <p className="text-pretty text-muted-foreground text-sm">
          {bill.forgivenReason === 'below_minimum'
            ? m.billing_bill_forgiven_below_minimum()
            : m.billing_bill_forgiven_waived()}
        </p>
      ) : null}
    </>
  );
}
