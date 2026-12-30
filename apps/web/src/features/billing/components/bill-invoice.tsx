import { m } from '@church/i18n/messages';
import { useServiceInvoiceDownload } from '../billing-queries';
import { billMonth } from './bill-text';
import type { BillInvoiceProps } from './bills.types';
import { ProviderDocument, ProviderDocumentError } from './provider-document';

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
 * A Bill's Service Invoice (nota fiscal) as the server names it (spec #1553,
 * section 9).
 */
export function BillInvoice({
  bill: { id, month, serviceInvoice },
  compact = false,
}: BillInvoiceProps) {
  const download = useServiceInvoiceDownload();
  const name = { month: billMonth(month) };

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
    return (
      <ProviderDocument
        text={{
          download: compact
            ? m.billing_invoice_download_short()
            : m.billing_invoice_download(),
          downloadName: m.billing_invoice_download_label(name),
          open: compact
            ? m.billing_invoice_open_short()
            : m.billing_invoice_open(),
          openName: m.billing_invoice_open_label(name),
        }}
        url={download.data?.pdfUrl}
        fileName={`nota-fiscal-${month}.pdf`}
        isPending={download.isPending}
        onAsk={() => download.mutate(id)}
        compact={compact}
      />
    );
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="bill-invoice"
    >
      {content()}
      <ProviderDocumentError
        error={download.error}
        refusal="SERVICE_INVOICE_NOT_AVAILABLE"
        failed={m.billing_invoice_download_failed()}
      />
    </div>
  );
}
