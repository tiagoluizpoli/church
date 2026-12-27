import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  BILL_PAYMENT_KEY,
  BILLING_KEY,
  BILLS_KEY,
  useBillPayment,
  useBillStatus,
} from '../billing-queries';
import { useIsInOverdueAlert } from '../billing-standing';
import { billDay, billMonth, billPastDue } from './bill-text';
import type { PayNowButtonProps, PayNowDialogProps } from './bills.types';
import { copyCode } from './copy-code';
import { PaymentConfirmed } from './payment-confirmed';
import { PixSection } from './pix-section';
import { SendBillButton } from './send-bill-button';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { RowActions, RowActionsMenu } from '@/components/row-actions';
import { Button, buttonVariants } from '@/components/ui/button';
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

/** A link beside the dialog's buttons, at their size: 44px on a phone. */
const LINK_BUTTON = buttonVariants({
  variant: 'outline',
  className: 'min-h-11 w-full text-sm md:min-h-0 md:text-xs',
});

/**
 * Pagar agora (spec #1551, section 10): the amount and due day, Pix copia e
 * cola with its QR, the boleto line with Baixar boleto, and Pagar com cartão
 * on the provider's page, which can also be sent to whoever pays. A button the provider gives nothing for isn't shown,
 * nor the boleto part of a Pix Automático charge, which is Pix only. While it
 * is open it asks whether the Bill is paid, and then says so by itself.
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
  // A refetch after the bank app answers BILL_NOT_PAYABLE once paid: the old codes must go.
  const notPayable =
    payment.isError &&
    requestErrorCode({ error: payment.error }) === 'BILL_NOT_PAYABLE';
  // On any other failed read the codes stay (#1790), unless the Bill left the overdue ones (#1918).
  const codesAreOld = notPayable || (noLongerOverdue && payment.isError);
  const data = codesAreOld ? undefined : payment.data;
  const boletoLine = data?.boleto?.line ?? '';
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
      onOpenChange={(open) => (open ? undefined : close())}
      title={m.billing_pay_title({ month: billMonth(bill.month) })}
      description={(billPastDue({ dueOn: bill.dueOn, timeZone })
        ? m.billing_pay_summary_overdue
        : m.billing_pay_summary)({
        amount: formatCentavos({ centavos: bill.totalCentavos }),
        due: billDay(bill.dueOn),
      })}
      data-testid="pay-now-dialog"
    >
      {/* One child: the empty region takes no gap of the window's. */}
      <div>
        <PaymentConfirmed isPaid={isPaid} month={bill.month} />
        {isPaid ? null : data ? (
          <div className="grid gap-6 pt-2 sm:grid-cols-2 md:pt-0">
            <PixSection pix={data.pix} />
            <div className="space-y-6">
              {data.boleto ? (
                <section className="space-y-3">
                  <h3 className="font-semibold text-base">
                    {m.billing_pay_boleto_title()}
                  </h3>
                  <div className="space-y-1">
                    <p className="text-muted-foreground text-sm">
                      {m.billing_pay_boleto_line()}
                    </p>
                    <p
                      className="break-all font-mono text-sm"
                      data-testid="boleto-line"
                    >
                      {boletoLine}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full md:min-h-0"
                    onClick={() =>
                      void copyCode({
                        code: boletoLine,
                        copied: m.billing_pay_boleto_copied(),
                      })
                    }
                  >
                    {m.billing_pay_boleto_copy()}
                  </Button>
                  {data.boleto.pdfUrl ? (
                    <a
                      href={data.boleto.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={LINK_BUTTON}
                    >
                      <ExternalLink aria-hidden />{' '}
                      {m.billing_pay_boleto_download()}
                    </a>
                  ) : null}
                  <p className="text-pretty text-muted-foreground text-sm">
                    {m.billing_pay_boleto_clearing()}
                  </p>
                </section>
              ) : null}
              {data.cardPageUrl ? (
                <section className="space-y-3">
                  <h3 className="font-semibold text-base">
                    {m.billing_pay_card_title()}
                  </h3>
                  <a
                    href={data.cardPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={LINK_BUTTON}
                  >
                    <ExternalLink aria-hidden /> {m.billing_pay_card()}
                  </a>
                </section>
              ) : null}
            </div>
            {data.cardPageUrl ? (
              <SendBillButton bill={bill} pageUrl={data.cardPageUrl} />
            ) : null}
            <p className="text-pretty text-muted-foreground text-sm sm:col-span-2">
              {m.billing_pay_next()}
            </p>
          </div>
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
            <Skeleton className="h-40 w-full" />
          </Pending>
        )}
      </div>
    </ResponsiveFormSurface>
  );
}

/** Pagar agora, only on a Bill the server says can be paid. */
export function PayNowButton({ bill }: PayNowButtonProps) {
  const [open, setOpen] = useState(false);
  const isInAlert = useIsInOverdueAlert({ billId: bill.id });
  // An open dialog stays: it is saying that the payment came.
  if (!bill.canPay && !open) return null;
  return (
    <>
      {/* The alert's button is the Bill's one. */}
      {isInAlert || !bill.canPay ? null : (
        <Button
          type="button"
          className="min-h-11 md:min-h-0"
          onClick={() => setOpen(true)}
        >
          {m.billing_pay_now()}
        </Button>
      )}
      {open ? (
        <PayNowDialog bill={bill} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** A past Bill's row actions (DESIGN.md, Row actions): no page of its own, so the ⋯ menu alone. */
export function PayNowRowAction({ bill }: PayNowButtonProps) {
  const [open, setOpen] = useState(false);
  const isInAlert = useIsInOverdueAlert({ billId: bill.id });
  const isOffered = bill.canPay && !isInAlert;
  // An open dialog stays: it is saying that the payment came.
  if (!isOffered && !open) return null;
  return (
    <RowActions className="max-md:ml-auto md:w-full">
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
    </RowActions>
  );
}
