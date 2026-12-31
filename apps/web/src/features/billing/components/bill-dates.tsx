import { m } from '@church/i18n/messages';
import { parseInstant, today } from '@lunalabs/time';
import { billDay, billMonth, billPastDue } from './bill-text';
import type { BillDatesProps, BillStanding } from './bills.types';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** The standings whose due day is still to be met. */
const OWED = new Set<BillStanding>(['open', 'overdue', 'no-payer']);

const PAID_WITH_TEXT = {
  pix: m.billing_bill_paid_pix,
  boleto: m.billing_bill_paid_boleto,
  card: m.billing_bill_paid_card,
};

/** The days a Bill was issued and is due, in the Church's time zone, and what it was paid with when known. */
export function BillDates({ bill, showsMonth = false }: BillDatesProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const isPastDue = billPastDue({ dueOn: bill.dueOn, timeZone });
  const isOwed = OWED.has(bill.standing);
  // Paid or forgiven early, a day still to come asks for nothing.
  const showsDue = isOwed || isPastDue;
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
      {showsDue ? (
        <>
          {' · '}
          <span
            className={cn(
              'whitespace-nowrap',
              isOwed && 'font-semibold text-foreground',
            )}
          >
            {(isPastDue ? m.billing_bill_due_past : m.billing_bill_due)({
              due: billDay(bill.dueOn),
            })}
          </span>
        </>
      ) : null}
      {bill.paidWith ? (
        <>
          {' · '}
          <span className="whitespace-nowrap">
            {PAID_WITH_TEXT[bill.paidWith]()}
          </span>
        </>
      ) : null}
    </p>
  );
}
