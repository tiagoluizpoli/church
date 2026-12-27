import { m } from '@church/i18n/messages';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { billDay, billMonth, billPastDue } from './bill-text';
import type { SendBillButtonProps } from './send-bill-button.types';
import { Button } from '@/components/ui/button';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { useTimezone } from '@/shared/hooks/use-timezone';

/**
 * Sends the Bill to whoever pays it (#2007): amount, due day and the
 * provider's page, through the device's share sheet, or copied where there is
 * none. Where neither works the text shows, to copy by hand.
 */
export function SendBillButton({ bill, pageUrl }: SendBillButtonProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const [copyFailed, setCopyFailed] = useState(false);
  const text = (
    billPastDue({ dueOn: bill.dueOn, timeZone })
      ? m.billing_pay_send_text_overdue
      : m.billing_pay_send_text
  )({
    month: billMonth(bill.month),
    amount: formatCentavos({ centavos: bill.totalCentavos }),
    due: billDay(bill.dueOn),
    url: pageUrl,
  });
  const send = async () => {
    setCopyFailed(false);
    // Undefined on a browser with no share sheet, whatever its type says.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return;
      } catch (refusal) {
        // The person closed the share sheet.
        if (refusal instanceof DOMException && refusal.name === 'AbortError')
          return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success(m.billing_pay_send_copied());
    } catch {
      // A non-secure origin (http:// on a phone) or a denied permission.
      setCopyFailed(true);
    }
  };

  return (
    <div className="space-y-3 border-t pt-4 sm:col-span-2">
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full sm:w-auto md:min-h-0"
        onClick={() => void send()}
      >
        <Send aria-hidden /> {m.billing_pay_send()}
      </Button>
      {copyFailed ? (
        <div className="space-y-1 text-sm" role="alert">
          <p className="text-destructive">{m.billing_pay_send_copy_failed()}</p>
          <p className="break-words" data-testid="send-bill-text">
            {text}
          </p>
        </div>
      ) : null}
    </div>
  );
}
