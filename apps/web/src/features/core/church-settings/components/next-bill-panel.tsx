import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  addCalendarDays,
  formatDayAndMonth,
  formatMonthYear,
  parseCalendarDay,
} from '@lunalabs/time';
import { useId } from 'react';
import { Badge } from '@/components/ui/badge';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { useNextBill } from '@/features/core/church-settings/church-modules-queries';
import type {
  LineDetailInput,
  MemberRangeView,
  NextBillPanelProps,
} from '@/features/core/church-settings/components/next-bill-panel.types';
import { RetryAlert } from '@/shared/components/retry-alert';

const dayAndMonth = (value: string) =>
  formatDayAndMonth({ day: parseCalendarDay({ value }) });

/** An amount of the Church's money, to the centavo. */
export function formatCentavos(centavos: number): string {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: 'BRL',
  }).format(centavos / 100);
}

/** The month a full line covers, or the days of this month a pro-rated one does. */
function lineDetail({ line, issuedOn }: LineDetailInput): string {
  const issued = parseCalendarDay({ value: issuedOn });
  if (line.kind === 'full') {
    return m.next_bill_full({
      month: formatMonthYear({ day: issued, locale: getLocale() }),
    });
  }
  const to = addCalendarDays({ day: issued, days: -1 });
  const from = addCalendarDays({ day: to, days: 1 - line.days });
  return line.days === 1
    ? m.next_bill_pro_rated_one({ from: formatDayAndMonth({ day: from }) })
    : m.next_bill_pro_rated_many({
        from: formatDayAndMonth({ day: from }),
        to: formatDayAndMonth({ day: to }),
        days: line.days,
      });
}

const formatCount = (count: number) =>
  new Intl.NumberFormat(getLocale()).format(count);

/** A Member Range in words: "faixa de 151 a 500 membros". */
export function rangeText({ from, upTo }: MemberRangeView): string {
  if (upTo === null) {
    return m.church_modules_range_last({ above: formatCount(from - 1) });
  }
  return from === 0
    ? m.church_modules_range_first({ upTo: formatCount(upTo) })
    : m.church_modules_range_between({
        from: formatCount(from),
        upTo: formatCount(upTo),
      });
}

/** A Member Range's bounds alone, for a label that already says "Faixa": "151 a 500 membros". */
export function rangeValue({ from, upTo }: MemberRangeView): string {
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

const totalText = (centavos: number) =>
  centavos === 0 ? m.next_bill_nothing() : formatCentavos(centavos);

/**
 * The Bill issued on the 1st, beside the list, for who may see the Church's
 * bills: it follows the unsaved switches, with the total as it stands struck
 * through when they change it.
 */
export function NextBillPanel({ changes, nameOf }: NextBillPanelProps) {
  const titleId = useId();
  const current = useNextBill({ changes: [], enabled: true });
  const drafted = useNextBill({ changes, enabled: changes.length > 0 });
  const query = changes.length > 0 ? drafted : current;
  const bill = query.data;
  const before = changes.length > 0 ? current.data?.totalCentavos : undefined;
  const isChanged = before !== undefined && before !== bill?.totalCentavos;

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={query.isFetching}
      className="surface-panel space-y-4 p-4"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={titleId} className="font-semibold text-lg">
            {m.next_bill_title()}
          </h2>
          {changes.length > 0 ? (
            <Badge variant="secondary">{m.next_bill_with_changes()}</Badge>
          ) : null}
        </div>
        {bill ? (
          <p className="text-muted-foreground text-sm">
            {m.next_bill_dates({
              issued: dayAndMonth(bill.issuedOn),
              due: dayAndMonth(bill.dueOn),
            })}
          </p>
        ) : null}
      </div>
      {bill ? (
        <>
          {bill.lines.length > 0 ? (
            <ul className="divide-y divide-border">
              {bill.lines.map((line) => (
                <li
                  key={`${line.module}-${line.kind}`}
                  className="flex items-baseline justify-between gap-3 py-2 first:pt-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm">{nameOf(line.module)}</p>
                    <p className="text-muted-foreground text-sm">
                      {lineDetail({ line, issuedOn: bill.issuedOn })}
                    </p>
                  </div>
                  <span className="shrink-0 font-medium text-sm tabular-nums">
                    {formatCentavos(line.amountCentavos)}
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
              {m.next_bill_note({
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
          <div className="flex items-baseline justify-between gap-3 border-t pt-3">
            <span className="font-semibold text-base">
              {m.next_bill_total()}
            </span>
            <span aria-live="polite" className="text-end tabular-nums">
              {isChanged ? (
                <s className="me-2 text-muted-foreground text-sm">
                  <span className="sr-only">{m.next_bill_before()} </span>
                  {totalText(before)}
                </s>
              ) : null}
              <span className="font-semibold text-lg">
                {totalText(bill.totalCentavos)}
              </span>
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
