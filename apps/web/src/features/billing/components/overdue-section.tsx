import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatMonthName, parseCalendarDay } from '@lunalabs/time';
import { CircleAlert } from 'lucide-react';
import { useId } from 'react';
import { useBillingProfile } from '../billing-queries';
import {
  firstToLockOf,
  useBillingStanding,
  useModuleLock,
} from '../billing-standing';
import {
  ATTENTION_ALERT_CLASS,
  ATTENTION_DESCRIPTION_CLASS,
} from './attention-alert';
import { billDay, billMonth } from './bill-text';
import { GraceRuler } from './grace-ruler';
import { OverduePayButton } from './overdue-pay-button';
import { SendBillButton } from './send-bill-button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import { formatCentavos } from '@/shared/billing/format-centavos';

/**
 * Faturamento's overdue, Lock and nothing-to-lock alert with every overdue
 * Bill, and the Grace Period ruler (spec #1552, section 12).
 */
export function OverdueSection() {
  const titleId = useId();
  const { data } = useBillingStanding();
  const { locked, lockWaiting } = useModuleLock();
  const hasPayer = useBillingProfile().data?.saved ?? false;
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
  const title = several
    ? m.billing_overdue_title_many()
    : m.billing_overdue_title_one();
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
      <Alert
        role="status"
        aria-labelledby={titleId}
        className={cn('px-4 py-3 md:px-5', ATTENTION_ALERT_CLASS)}
      >
        <CircleAlert aria-hidden className="mt-1" />
        <AlertTitle id={titleId} className="font-semibold text-base">
          {title}
        </AlertTitle>
        <AlertDescription
          className={cn('space-y-2', ATTENTION_DESCRIPTION_CLASS)}
        >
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
                  <div className="flex flex-wrap items-start gap-2 max-sm:w-full">
                    <OverduePayButton
                      bill={overdue}
                      label={
                        several
                          ? m.billing_overdue_pay_month({ month })
                          : undefined
                      }
                    />
                    {/* With nobody to charge there is no payment page yet. */}
                    {hasPayer ? (
                      <SendBillButton
                        bill={{
                          id: overdue.billId,
                          month: overdue.month,
                          dueOn: overdue.dueOn,
                          totalCentavos: overdue.amountCentavos,
                        }}
                        label={
                          several
                            ? m.billing_overdue_send_month({ month })
                            : undefined
                        }
                      />
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <p>{m.billing_bill_clearing()}</p>
        </AlertDescription>
      </Alert>
      {data.nothingToLock ? null : (
        <GraceRuler
          bill={bill}
          isOneOfSeveral={several}
          lockWaiting={lockWaiting && !locked}
          modulesOffOn={locked ? lockedModulesOffOn : null}
        />
      )}
    </>
  );
}
