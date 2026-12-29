import { m } from '@church/i18n/messages';
import { parseInstant, today } from '@lunalabs/time';
import { billDay, billMonth, billPastDue } from './bill-text';
import type { BillDatesProps, BillStanding } from './bills.types';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** The standings whose due day is still to be met. */
const OWED = new Set<BillStanding>(['open', 'overdue', 'no-payer']);

/** The days a Bill was issued and is due, in the Church's time zone. */
export function BillDates({ bill, showsMonth = false }: BillDatesProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const isPastDue = billPastDue({ dueOn: bill.dueOn, timeZone });
  return (
    <p className="text-muted-foreground text-sm">
      {showsMonth ? (
        <>
          <span>{billMonth(bill.month)}</span>
          {' · '}
        </>
      ) : null}
      {m.billing_bill_issued({
        issued: billDay(
          today({
            instant: parseInstant({ value: bill.issuedAt }),
            timeZone,
          }),
        ),
      })}
      {' · '}
      <span
        className={cn(
          'whitespace-nowrap',
          OWED.has(bill.standing) && 'font-semibold text-foreground',
        )}
      >
        {(isPastDue ? m.billing_bill_due_past : m.billing_bill_due)({
          due: billDay(bill.dueOn),
        })}
      </span>
    </p>
  );
}
