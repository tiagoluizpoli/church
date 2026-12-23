import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BILLING_KEY, BILLS_KEY, useBillPayment } from '../billing-queries';
import { billDay, billMonth, billPastDue } from './bill-text';
import type { PayNowButtonProps, PayNowDialogProps } from './bills.types';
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

async function copyPix(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    toast.success(m.billing_pay_pix_copied());
  } catch {
    // A non-secure origin (http:// on a phone) or a denied permission.
    toast.error(m.billing_pay_copy_failed());
  }
}

/**
 * Pagar agora (spec #1551, section 10): the amount and due day, Pix copia e
 * cola with its QR, the boleto line with Baixar boleto, and Pagar com cartão
 * on the provider's page. A button the provider gives nothing for isn't shown,
 * nor the boleto part of a Pix Automático charge, which is Pix only.
 */
export function PayNowDialog({ bill, onClose }: PayNowDialogProps) {
  const queryClient = useQueryClient();
  const { churchTimezone: timeZone } = useTimezone();
  const payment = useBillPayment({ billId: bill.id });
  // A refetch after the bank app answers BILL_NOT_PAYABLE once paid: the old codes must go.
  const notPayable =
    payment.isError &&
    requestErrorCode({ error: payment.error }) === 'BILL_NOT_PAYABLE';
  const data = notPayable ? undefined : payment.data;
  const close = () => {
    void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
    void queryClient.invalidateQueries({ queryKey: BILLS_KEY });
    onClose();
  };

  return (
    <ResponsiveFormSurface
      open
      medium
      onOpenChange={(open) => (open ? undefined : close())}
      title={m.billing_pay_title({ month: billMonth(bill.month) })}
      description={(billPastDue({ dueOn: bill.dueOn, timeZone })
        ? m.billing_pay_summary_overdue
        : m.billing_pay_summary)({
        amount: formatCentavos(bill.totalCentavos),
        due: billDay(bill.dueOn),
      })}
      data-testid="pay-now-dialog"
    >
      {data ? (
        <div className="grid gap-6 pt-2 sm:grid-cols-2 md:pt-0">
          <section className="space-y-3">
            <h3 className="font-semibold text-base">
              {m.billing_pay_pix_title()}
            </h3>
            <img
              src={`data:image/png;base64,${data.pix.qrImagePngBase64}`}
              alt={m.billing_pay_pix_qr()}
              className="size-40 rounded-md bg-white p-2"
            />
            <Button
              type="button"
              className="min-h-11 w-full md:min-h-0"
              onClick={() => void copyPix(data.pix.copyPaste)}
            >
              {m.billing_pay_pix_copy()}
            </Button>
            <div className="space-y-1">
              <p className="text-muted-foreground text-sm">
                {m.billing_pay_pix_code()}
              </p>
              <p className="break-all font-mono text-sm" data-testid="pix-code">
                {data.pix.copyPaste}
              </p>
            </div>
          </section>
          <section className="space-y-3">
            {data.boleto ? (
              <>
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
                    {data.boleto.line}
                  </p>
                </div>
                {data.boleto.pdfUrl ? (
                  <a
                    href={data.boleto.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({
                      variant: 'outline',
                      className: 'min-h-11 w-full md:min-h-0',
                    })}
                  >
                    <ExternalLink aria-hidden />{' '}
                    {m.billing_pay_boleto_download()}
                  </a>
                ) : null}
              </>
            ) : null}
            {data.cardPageUrl ? (
              <a
                href={data.cardPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({
                  variant: 'outline',
                  className: 'min-h-11 w-full md:min-h-0',
                })}
              >
                <ExternalLink aria-hidden /> {m.billing_pay_card()}
              </a>
            ) : null}
          </section>
        </div>
      ) : notPayable ? (
        <p
          className="text-pretty text-muted-foreground text-sm"
          data-testid="pay-now-not-payable"
        >
          {requestErrorMessage(payment.error)}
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
    </ResponsiveFormSurface>
  );
}

/** Pagar agora, only on a Bill the server says can be paid. */
export function PayNowButton({ bill }: PayNowButtonProps) {
  const [open, setOpen] = useState(false);
  if (!bill.canPay) return null;
  return (
    <>
      <Button
        type="button"
        className="min-h-11 md:min-h-0"
        onClick={() => setOpen(true)}
      >
        {m.billing_pay_now()}
      </Button>
      {open ? (
        <PayNowDialog bill={bill} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** A past Bill's row actions (DESIGN.md, Row actions): no page of its own, so the ⋯ menu alone. */
export function PayNowRowAction({ bill }: PayNowButtonProps) {
  const [open, setOpen] = useState(false);
  if (!bill.canPay) return null;
  return (
    <RowActions className="max-md:ml-auto md:w-full">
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
      {open ? (
        <PayNowDialog bill={bill} onClose={() => setOpen(false)} />
      ) : null}
    </RowActions>
  );
}
