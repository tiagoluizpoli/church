import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  addCalendarDays,
  formatDayAndMonth,
  formatMonthYear,
  parseCalendarDay,
} from '@lunalabs/time';
import { useId } from 'react';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { useNextBill } from '@/features/billing/billing-queries';
import type {
  LineDetailInput,
  NextBillPanelProps,
  TrialEndInput,
} from '@/features/billing/components/next-bill-panel.types';
import { noBillText } from '@/features/billing/components/no-bill-text';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { formatListPrice } from '@/shared/billing/format-list-price';
import { formatCount, rangeText } from '@/shared/billing/member-range-text';
import { RetryAlert } from '@/shared/components/retry-alert';

const dayAndMonth = (value: string) =>
  formatDayAndMonth({ day: parseCalendarDay({ value }) });

/** The month a full line covers, or the days of this month a pro-rated one does. */
function lineDetail({ line, issuedOn }: LineDetailInput): string {
  const issued = parseCalendarDay({ value: issuedOn });
  if (line.kind === 'full') {
    return m.next_bill_full({
      month: formatMonthYear({ day: issued, locale: getLocale() }),
    });
  }
  const to = line.throughDay
    ? parseCalendarDay({ value: line.throughDay })
    : addCalendarDays({ day: issued, days: -1 });
  const from = addCalendarDays({ day: to, days: 1 - line.days });
  return line.days === 1
    ? m.next_bill_pro_rated_one({ from: formatDayAndMonth({ day: from }) })
    : m.next_bill_pro_rated_many({
        from: formatDayAndMonth({ day: from }),
        to: formatDayAndMonth({ day: to }),
        days: line.days,
      });
}

/** A Trial that ends before the 1st has lines and no note: said once, on its first line. */
function trialEnd({ bill, index }: TrialEndInput): string | null {
  const { module, unitPriceReais } = bill.lines[index];
  const trial = bill.runningTrials.find((running) => running.module === module);
  const first = bill.lines.findIndex((line) => line.module === module);
  if (!trial || first !== index) return null;
  return m.church_modules_trial_running({
    date: dayAndMonth(trial.lastDay),
    price: m.church_modules_price_per_month({
      price: formatListPrice({ priceReais: unitPriceReais }),
    }),
  });
}

const totalText = (centavos: number) =>
  centavos === 0 ? m.next_bill_nothing() : formatCentavos({ centavos });

/** The Bill issued on the 1st, as the Modules stand, for who may see the Church's bills. */
export function NextBillPanel({ nameOf }: NextBillPanelProps) {
  const titleId = useId();
  const query = useNextBill({ changes: [], enabled: true });
  const bill = query.data;
  // A month with no Bill: no dates, lines, notes or total to show.
  const noBill = bill ? noBillText(bill) : null;
  // Said here too: Finance alone can't open Módulos.
  const turnOffs = bill?.turningOff.map(({ module, day }) => (
    <p key={module} className="text-pretty text-muted-foreground text-sm">
      {day
        ? m.next_bill_turns_off_after({
            module: nameOf(module),
            // Its last day on, as Módulos says it.
            date: formatDayAndMonth({
              day: addCalendarDays({
                day: parseCalendarDay({ value: day }),
                days: -1,
              }),
            }),
          })
        : m.next_bill_turns_off_after_event({ module: nameOf(module) })}
    </p>
  ));

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={query.isFetching}
      className="surface-panel workspace-panel-lg space-y-4"
    >
      <div className="space-y-1">
        <h2 id={titleId} className="workspace-section-title">
          {m.next_bill_title()}
        </h2>
        {bill && !noBill ? (
          <p className="text-muted-foreground text-sm">
            {m.next_bill_dates({
              issued: dayAndMonth(bill.issuedOn),
              due: dayAndMonth(bill.dueOn),
            })}
          </p>
        ) : null}
      </div>
      {noBill ? (
        <>
          <p className="text-pretty text-muted-foreground text-sm">{noBill}</p>
          {turnOffs}
        </>
      ) : bill ? (
        <>
          {bill.lines.length > 0 ? (
            <ul className="divide-y divide-border">
              {bill.lines.map((line, index) => (
                <li
                  key={`${line.module}-${line.kind}`}
                  className="flex items-baseline justify-between gap-3 py-2 first:pt-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm">{nameOf(line.module)}</p>
                    <p className="text-muted-foreground text-sm">
                      {lineDetail({ line, issuedOn: bill.issuedOn })}
                    </p>
                    <p className="text-pretty text-muted-foreground text-sm empty:hidden">
                      {trialEnd({ bill, index })}
                    </p>
                  </div>
                  <span className="shrink-0 font-medium text-sm tabular-nums">
                    {formatCentavos({ centavos: line.amountCentavos })}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {bill.notes.map((note) => (
            <p
              key={note.module}
              className="text-pretty text-muted-foreground text-sm"
            >
              {'locked' in note
                ? m.next_bill_locked_note({ module: nameOf(note.module) })
                : m.next_bill_note({
                    module: nameOf(note.module),
                    date: formatDayAndMonth({
                      day: addCalendarDays({
                        day: parseCalendarDay({ value: note.chargeableFrom }),
                        days: -1,
                      }),
                    }),
                    bill: dayAndMonth(note.firstBillOn),
                  })}
            </p>
          ))}
          {turnOffs}
          <div className="flex items-baseline justify-between gap-3 border-t pt-3">
            <span className="font-semibold text-base">
              {m.next_bill_total()}
            </span>
            <span className="text-end font-semibold text-lg tabular-nums">
              {totalText(bill.totalCentavos)}
            </span>
          </div>
          <p className="text-pretty text-muted-foreground text-sm">
            {m.next_bill_range({
              range: rangeText(bill.memberRange),
              count: formatCount(bill.memberCount),
            })}
          </p>
        </>
      ) : query.isError ? (
        <RetryAlert
          testId="next-bill-error"
          message={m.next_bill_load_failed()}
          onRetry={() => query.refetch()}
        />
      ) : (
        <Pending label={m.next_bill_loading()}>
          <Skeleton className="h-32 w-full" />
        </Pending>
      )}
    </section>
  );
}
