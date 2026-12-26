import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatMonthName, parseCalendarDay } from '@lunalabs/time';
import { CircleAlert } from 'lucide-react';
import { useId } from 'react';
import {
  firstToLockOf,
  useBillingStanding,
  useModuleLock,
} from '../billing-standing';
import { billDay, billMonth } from './bill-text';
import { GraceRuler } from './grace-ruler';
import { OverduePayButton } from './overdue-pay-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { formatCentavos } from '@/shared/billing/format-centavos';

/**
 * Faturamento's overdue, Lock and nothing-to-lock alert with every overdue
 * Bill, and the Grace Period ruler (spec #1552, section 12).
 */
export function OverdueSection() {
  const titleId = useId();
  const { data } = useBillingStanding();
  const { locked, lockWaiting } = useModuleLock();
  const bills = data?.overdueBills ?? [];
  const bill = firstToLockOf(bills);
  if (!data || !bill) return null;

  const several = bills.length > 1;
  const { lockedModulesOffOn } = data;
  // The server decides the day (#1912): this month's 1st while a turn-off waits.
  const unlocking = {
    month: lockedModulesOffOn
      ? formatMonthName({
          day: parseCalendarDay({ value: lockedModulesOffOn }),
          locale: getLocale(),
        })
      : '',
  };
  const overdueTitle = several
    ? m.billing_overdue_title_many()
    : m.billing_overdue_title_one();
  const title = locked ? m.billing_lock_banner_locked() : overdueTitle;
  const body = locked
    ? several
      ? m.billing_overdue_unlock_many(unlocking)
      : m.billing_overdue_unlock_one(unlocking)
    : data.nothingToLock
      ? m.billing_lock_banner_nothing()
      : lockWaiting
        ? m.billing_overdue_lock_waiting()
        : m.billing_overdue_lock_on({ date: billDay(bill.lockOn) });

  return (
    <>
      <Alert role="status" aria-labelledby={titleId}>
        <CircleAlert aria-hidden />
        <AlertTitle id={titleId} className="text-sm">
          {title}
        </AlertTitle>
        <AlertDescription className="space-y-2 text-sm">
          <p>{body}</p>
          <ul className="divide-y divide-border">
            {bills.map((overdue) => {
              const month = billMonth(overdue.month);
              return (
                <li
                  key={overdue.billId}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                  data-testid="overdue-bill"
                >
                  <span className="text-foreground">
                    {m.billing_overdue_bill({
                      month,
                      amount: formatCentavos({
                        centavos: overdue.amountCentavos,
                      }),
                      due: billDay(overdue.dueOn),
                    })}
                  </span>
                  <OverduePayButton
                    bill={overdue}
                    label={
                      several
                        ? m.billing_overdue_pay_month({ month })
                        : undefined
                    }
                  />
                </li>
              );
            })}
          </ul>
        </AlertDescription>
      </Alert>
      {data.nothingToLock ? null : <GraceRuler bill={bill} />}
    </>
  );
}
