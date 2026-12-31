import { m } from '@church/i18n/messages';
import { useBillReceipt } from '../billing-queries';
import { billMonth } from './bill-text';
import type { BillReceiptProps } from './bills.types';
import { ProviderDocument, ProviderDocumentError } from './provider-document';

/** The comprovante of a paid Bill, from the payment provider. */
export function BillReceipt({ bill: { id, month } }: BillReceiptProps) {
  const receipt = useBillReceipt();
  const name = { month: billMonth(month) };
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="bill-receipt"
    >
      <ProviderDocument
        text={{
          download: m.billing_receipt_download(),
          downloadName: m.billing_receipt_download_label(name),
          open: m.billing_receipt_open(),
          openName: m.billing_receipt_open_label(name),
        }}
        url={receipt.data?.receiptUrl}
        fileName={`comprovante-${month}.pdf`}
        isPending={receipt.isPending}
        onAsk={() => receipt.mutate(id)}
      />
      <ProviderDocumentError
        error={receipt.error}
        refusal="BILL_RECEIPT_NOT_AVAILABLE"
        failed={m.billing_receipt_failed()}
      />
    </div>
  );
}
