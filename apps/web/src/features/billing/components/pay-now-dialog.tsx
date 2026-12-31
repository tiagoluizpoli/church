import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import {
  BILL_PAYMENT_KEY,
  BILLING_KEY,
  BILLS_KEY,
  useBillPayment,
  useBillStatus,
} from '../billing-queries';
import {
  useBillingStanding,
  useIsInOverdueAlert,
  useModuleLock,
} from '../billing-standing';
import { billDay, billMonth, billPastDue } from './bill-text';
import type {
  BillActionsProps,
  PayBillActionsProps,
  PayNowDialogProps,
} from './bills.types';
import { PayWays } from './pay-ways';
import { PaymentConfirmed } from './payment-confirmed';
import { SendBillButton } from './send-bill-button';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { RowActionsMenu } from '@/components/row-actions';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/**
 * Pagar agora (spec #1551, section 10): the amount and due day, then Pix,
 * boleto or card, one at a time, over a footer that waits for the payment and
 * can send the provider's page to whoever pays. While it is open it asks
 * whether the Bill is paid, and then says so by itself.
 */
export function PayNowDialog({
  bill,
  noLongerOverdue = false,
  onClose,
}: PayNowDialogProps) {
  const queryClient = useQueryClient();
  const { churchTimezone: timeZone } = useTimezone();
  const payment = useBillPayment({ billId: bill.id });
  const status = useBillStatus({ billId: bill.id }).data?.status;
  const isPaid = status === 'paid';
  const standing = useBillingStanding().data;
  const { locked, lockWaiting } = useModuleLock();
  const overdue = standing?.overdueBills.find(
    ({ billId }) => billId === bill.id,
  );
  /** The Lock still ahead: a boleto paid now can clear too late for it. */
  const lockOn =
    overdue && !standing?.nothingToLock && !locked && !lockWaiting
      ? overdue.lockOn
      : null;
  // A refetch after the bank app answers BILL_NOT_PAYABLE once paid: the old codes must go.
  const notPayable =
    payment.isError &&
    requestErrorCode({ error: payment.error }) === 'BILL_NOT_PAYABLE';
  // On any other failed read the codes stay (#1790), unless the Bill left the overdue ones (#1918).
  const codesAreOld = notPayable || (noLongerOverdue && payment.isError);
  const data = codesAreOld ? undefined : payment.data;
  const amount = formatCentavos({ centavos: bill.totalCentavos });
  const readPageAgain = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
    void queryClient.invalidateQueries({ queryKey: BILLS_KEY });
  }, [queryClient]);
  const close = () => {
    readPageAgain();
    onClose();
  };

  // The page behind says it too, and its alerts and banner go.
  useEffect(() => {
    if (isPaid) readPageAgain();
  }, [isPaid, readPageAgain]);

  // Forgiven meanwhile: reading the payment again takes the old codes away.
  const isOwed = status === undefined || status === 'unpaid' || isPaid;
  useEffect(() => {
    if (isOwed) return;
    void queryClient.invalidateQueries({ queryKey: BILL_PAYMENT_KEY });
  }, [isOwed, queryClient]);

  return (
    <ResponsiveFormSurface
      open
      medium
      // Another way to pay is shorter or taller: on a phone the tabs stay under the finger.
      holdsPhoneHeight
      onOpenChange={(open) => (open ? undefined : close())}
      title={m.billing_pay_title({ month: billMonth(bill.month) })}
      // Once paid, no due day is left to meet.
      description={
        isPaid
          ? amount
          : (billPastDue({ dueOn: bill.dueOn, timeZone })
              ? m.billing_pay_summary_overdue
              : m.billing_pay_summary)({ amount, due: billDay(bill.dueOn) })
      }
      footer={
        data && !isPaid ? (
          <>
            <div className="flex items-start gap-3 text-sm sm:mr-auto sm:flex-1">
              <span
                aria-hidden
                className="relative mt-1.5 flex size-2 shrink-0"
              >
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/60 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2 rounded-full bg-primary" />
              </span>
              <div>
                <p className="font-semibold">{m.billing_pay_waiting()}</p>
                <p className="text-pretty text-muted-foreground">
                  {m.billing_pay_next()}
                </p>
              </div>
            </div>
            {data.cardPageUrl ? (
              <SendBillButton bill={bill} pageUrl={data.cardPageUrl} />
            ) : null}
          </>
        ) : undefined
      }
      data-testid="pay-now-dialog"
    >
      {/* One child: the empty region takes no gap of the window's. */}
      <div>
        <PaymentConfirmed isPaid={isPaid} bill={bill} onClose={close} />
        {isPaid ? null : data ? (
          <PayWays payment={data} lockOn={lockOn} />
        ) : notPayable ? (
          <p
            className="text-pretty text-muted-foreground text-sm"
            data-testid="pay-now-not-payable"
          >
            {payment.data
              ? m.billing_pay_codes_gone()
              : requestErrorMessage(payment.error)}
          </p>
        ) : payment.isError ? (
          <RetryAlert
            testId="pay-now-error"
            message={`${m.billing_pay_load_error()} ${requestErrorMessage(payment.error)}`}
            onRetry={() => void payment.refetch()}
            disabled={payment.isFetching}
          />
        ) : (
          <Pending label={m.billing_pay_loading()}>
            <Skeleton className="radius-surface h-72 w-full" />
          </Pending>
        )}
      </div>
    </ResponsiveFormSurface>
  );
}

/** Pagar agora, and sending the Bill to whoever pays it, only on one the server says can be paid. */
export function PayBillActions({ bill, isPixAutomatic }: PayBillActionsProps) {
  const [open, setOpen] = useState(false);
  const isInAlert = useIsInOverdueAlert({ billId: bill.id });
  // An open dialog stays: it is saying that the payment came.
  if (!bill.canPay && !open) return null;
  return (
    <>
      {/* The alert's button is the Bill's one. */}
      {isInAlert || !bill.canPay ? null : (
        <div className="space-y-2 max-sm:w-full">
          <div className="flex flex-wrap items-start gap-2">
            <Button
              type="button"
              className="min-h-11 max-sm:w-full md:min-h-0"
              onClick={() => setOpen(true)}
            >
              {m.billing_pay_now()}
            </Button>
            <SendBillButton bill={bill} />
          </div>
          {/* Its charge is Pix alone. */}
          {isPixAutomatic ? null : (
            <p className="text-muted-foreground text-sm">
              {m.billing_pay_ways()}
            </p>
          )}
        </div>
      )}
      {open ? (
        <PayNowDialog bill={bill} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** Pagar agora in a past Bill's row: the ⋯ menu after the eye (DESIGN.md, Row actions). */
export function PayNowRowAction({ bill }: BillActionsProps) {
  const [open, setOpen] = useState(false);
  const isInAlert = useIsInOverdueAlert({ billId: bill.id });
  const isOffered = bill.canPay && !isInAlert;
  // An open dialog stays: it is saying that the payment came.
  if (!isOffered && !open) return null;
  return (
    <>
      {isOffered ? (
        <RowActionsMenu
          label={m.row_actions_menu_label({ name: billMonth(bill.month) })}
        >
          <DropdownMenuItem
            className="min-h-11 md:min-h-0"
            onClick={() => setOpen(true)}
          >
            {m.billing_pay_now()}
          </DropdownMenuItem>
        </RowActionsMenu>
      ) : null}
      {open ? (
        <PayNowDialog bill={bill} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
