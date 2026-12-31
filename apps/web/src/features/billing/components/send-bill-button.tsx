import { m } from '@church/i18n/messages';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { billPaymentQuery } from '../billing-queries';
import { billDay, billMonth, billPastDue } from './bill-text';
import { PAYMENT_SITE } from './payment-site';
import type { SendBillButtonProps } from './send-bill-button.types';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { GetBillPayment200 } from '@/infrastructure/api/churchAPI.schemas';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { requestErrorMessage } from '@/shared/utils/request-error-message';
import { activeChurchApi } from '@/utils/api-instances';

const CHURCH_NAME_STALE_MS = 60_000;

/**
 * Sends the Bill to whoever pays it (#2007): whose it is, amount, due day and
 * the provider's page, through the device's share sheet, or copied where there
 * is none. Where neither works the text shows, to copy by hand. Not offered
 * without the Church's name: a bare payment link looks like a scam.
 */
export function SendBillButton({ bill, payment, label }: SendBillButtonProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const queryClient = useQueryClient();
  /** The text neither shared nor copied, to copy by hand. */
  const [uncopied, setUncopied] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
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
  /** Null where the provider gives no page. */
  const textOf = ({ cardPageUrl: url, provider }: GetBillPayment200) => {
    if (!url) return null;
    const isPastDue = billPastDue({ dueOn: bill.dueOn, timeZone });
    const site = PAYMENT_SITE[provider]?.();
    const parts = {
      church: church.name,
      month: billMonth(bill.month),
      amount: formatCentavos({ centavos: bill.totalCentavos }),
      due: billDay(bill.dueOn),
      url,
    };
    if (!site) {
      return isPastDue
        ? m.billing_pay_send_text_overdue(parts)
        : m.billing_pay_send_text(parts);
    }
    return isPastDue
      ? m.billing_pay_send_text_overdue_at({ ...parts, site })
      : m.billing_pay_send_text_at({ ...parts, site });
  };
  /** The text, or null once the person was told why there is none. */
  const readText = async (): Promise<string | null> => {
    setIsReading(true);
    try {
      const text = textOf(
        await queryClient.fetchQuery(
          billPaymentQuery({ churchId, billId: bill.id }),
        ),
      );
      if (!text) toast.error(m.billing_pay_send_no_page());
      return text;
    } catch (error) {
      toast.error(requestErrorMessage(error));
      return null;
    } finally {
      setIsReading(false);
    }
  };
  const send = async () => {
    setUncopied(null);
    // Read before the first wait: a phone shares only straight from the press.
    const text = payment ? textOf(payment) : await readText();
    if (!text) return;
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
      setUncopied(text);
    }
  };

  return (
    <div className="min-w-0 space-y-3 max-sm:w-full">
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full text-foreground sm:w-auto md:min-h-0"
        disabled={isReading}
        aria-label={label}
        onClick={() => void send()}
      >
        {isReading ? <Spinner /> : <Send aria-hidden />} {m.billing_pay_send()}
      </Button>
      {uncopied ? (
        <div className="space-y-1 text-sm" role="alert">
          <p className="text-destructive">{m.billing_pay_send_copy_failed()}</p>
          <p className="break-words" data-testid="send-bill-text">
            {uncopied}
          </p>
        </div>
      ) : null}
    </div>
  );
}
