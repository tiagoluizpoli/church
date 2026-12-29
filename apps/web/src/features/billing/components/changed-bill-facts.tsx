import { m } from '@church/i18n/messages';
import { formatDayAndMonth, parseCalendarDay } from '@lunalabs/time';
import type { ChangedBillFactsProps } from '@/features/billing/components/changed-bill-facts.types';
import { noBillText } from '@/features/billing/components/no-bill-text';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { Fact } from '@/shared/components/fact';
import { RetryAlert } from '@/shared/components/retry-alert';

const dayAndMonth = (value: string) =>
  formatDayAndMonth({ day: parseCalendarDay({ value }) });

/**
 * What one Module switch does to the next Bill, before it is confirmed. While
 * the amounts are asked, or fail, this says so in their place.
 */
export function ChangedBillFacts({
  bill: { status, before, after, retry },
}: ChangedBillFactsProps) {
  if (status === 'failed') {
    return (
      <RetryAlert
        testId="changed-bill-error"
        message={m.next_bill_load_failed()}
        onRetry={retry}
      />
    );
  }
  if (status === 'loading' || !before || !after) {
    return (
      <p role="status" className="min-h-16 text-muted-foreground text-sm">
        {m.next_bill_loading()}
      </p>
    );
  }
  const without = m.next_bill_change_without({
    total: formatCentavos({ centavos: before.totalCentavos }),
  });
  const noBill = noBillText(after);
  if (noBill) {
    return (
      <dl>
        <Fact term={m.next_bill_title()}>
          {noBill}
          {before.totalCentavos > 0 ? (
            <span className="block">{without}</span>
          ) : null}
        </Fact>
      </dl>
    );
  }
  const total = formatCentavos({ centavos: after.totalCentavos });
  const due = dayAndMonth(after.dueOn);
  const isSame = after.totalCentavos === before.totalCentavos;
  const isNothing = after.totalCentavos === 0;
  // A Module the change leaves in its Trial: its first charge comes on a later Bill.
  const firstBills = after.notes.flatMap((note) =>
    'firstBillOn' in note &&
    !before.notes.some(({ module }) => module === note.module)
      ? [note]
      : [],
  );
  return (
    <dl className="space-y-3">
      {firstBills.map(({ module, firstBillOn }) => (
        <Fact key={module} term={m.next_bill_change_first()}>
          {m.next_bill_change_first_value({ bill: dayAndMonth(firstBillOn) })}
        </Fact>
      ))}
      <Fact
        term={m.next_bill_change_title({ issued: dayAndMonth(after.issuedOn) })}
      >
        {isSame ? (
          isNothing ? (
            m.next_bill_change_same_nothing()
          ) : (
            m.next_bill_change_same({ total, due })
          )
        ) : (
          <>
            <strong className="font-semibold">
              {isNothing
                ? m.next_bill_change_nothing()
                : m.next_bill_change_total({ total, due })}
            </strong>{' '}
            {without}
          </>
        )}
      </Fact>
    </dl>
  );
}
