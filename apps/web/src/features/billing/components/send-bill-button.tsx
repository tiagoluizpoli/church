import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { billDay, billMonth, billPastDue } from './bill-text';
import type { SendBillButtonProps } from './send-bill-button.types';
import { Button } from '@/components/ui/button';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { activeChurchApi } from '@/utils/api-instances';

const CHURCH_NAME_STALE_MS = 60_000;

/**
 * Sends the Bill to whoever pays it (#2007): whose it is, amount, due day and
 * the provider's page, through the device's share sheet, or copied where there
 * is none. Where neither works the text shows, to copy by hand. Not offered
 * without the Church's name: a bare payment link looks like a scam.
 */
export function SendBillButton({ bill, pageUrl }: SendBillButtonProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const [copyFailed, setCopyFailed] = useState(false);
  const churchId = useCallerCapabilitiesScope()?.churchId;
  // The shell's own read, so it is there before the dialog opens.
  const { data: church } = useQuery({
    queryKey: ['active-church', 'options'],
    queryFn: () => activeChurchApi.listActiveChurchOptions(),
    staleTime: CHURCH_NAME_STALE_MS,
    select: ({ churches }) =>
      churches.find((option) => option.churchId === churchId),
  });
  if (!church) return null;
  const text = (
    billPastDue({ dueOn: bill.dueOn, timeZone })
      ? m.billing_pay_send_text_overdue
      : m.billing_pay_send_text
  )({
    church: church.name,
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
