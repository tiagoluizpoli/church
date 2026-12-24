import { m } from '@church/i18n/messages';
import { Download, ExternalLink } from 'lucide-react';
import { useServiceInvoiceDownload } from '../billing-queries';
import { billMonth } from './bill-text';
import type { BillInvoiceProps } from './bills.types';
import { Button, buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/** Each state's words: a sentence, and the one word of the table's column. */
const STATE_TEXT = {
  issuing: {
    full: m.billing_invoice_issuing,
    short: m.billing_invoice_issuing_short,
  },
  ready: {
    full: m.billing_invoice_issued,
    short: m.billing_invoice_issued_short,
  },
  late: { full: m.billing_invoice_late, short: m.billing_invoice_late_short },
  cancelled: {
    full: m.billing_invoice_cancelled,
    short: m.billing_invoice_cancelled_short,
  },
};

/**
 * A link that arrives where its button was takes the focus the button left
 * behind, never one the person has since moved.
 */
const takeLostFocus = (link: HTMLAnchorElement | null) => {
  if (document.activeElement === document.body) link?.focus();
};

/**
 * A Bill's Service Invoice (nota fiscal) as the server names it (spec #1553,
 * section 9). Its link is asked on the click and then tapped, as Baixar boleto
 * is: a tab opened after a wait is one a phone's browser may block.
 */
export function BillInvoice({
  bill: { id, month, serviceInvoice },
  compact = false,
}: BillInvoiceProps) {
  const download = useServiceInvoiceDownload();
  const name = { month: billMonth(month) };
  const actionClass = compact ? '' : 'min-h-11 md:min-h-0';
  const size = compact ? 'sm' : 'default';

  const content = () => {
    if (!serviceInvoice) {
      return (
        <>
          <span aria-hidden>–</span>
          <span className="sr-only">{m.billing_invoice_none()}</span>
        </>
      );
    }
    const { state, canDownload } = serviceInvoice;
    if (!canDownload) {
      return (
        <span className={compact ? undefined : 'text-pretty text-sm'}>
          {STATE_TEXT[state][compact ? 'short' : 'full']()}
        </span>
      );
    }
    if (download.data) {
      return (
        <a
          ref={takeLostFocus}
          href={download.data.pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={m.billing_invoice_open_label(name)}
          className={buttonVariants({
            variant: 'outline',
            size,
            className: actionClass,
          })}
        >
          <ExternalLink aria-hidden />
          {compact ? m.billing_invoice_open_short() : m.billing_invoice_open()}
        </a>
      );
    }
    return (
      <Button
        type="button"
        variant="outline"
        size={size}
        className={actionClass}
        aria-label={m.billing_invoice_download_label(name)}
        disabled={download.isPending}
        // Keyboard focus stays on it while the link is asked.
        focusableWhenDisabled
        onClick={() => download.mutate(id)}
      >
        {download.isPending ? <Spinner /> : <Download aria-hidden />}
        {compact
          ? m.billing_invoice_download_short()
          : m.billing_invoice_download()}
      </Button>
    );
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="bill-invoice"
    >
      {content()}
      {download.isError ? (
        <p
          role="alert"
          className="max-w-64 whitespace-normal text-pretty text-destructive text-sm"
        >
          {requestErrorCode({ error: download.error }) ===
          'SERVICE_INVOICE_NOT_AVAILABLE'
            ? requestErrorMessage(download.error)
            : m.billing_invoice_download_failed()}
        </p>
      ) : null}
    </div>
  );
}
