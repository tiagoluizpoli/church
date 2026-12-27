import { m } from '@church/i18n/messages';
import { billDay, standingText } from './bill-text';
import type { BillStandingBadgeProps } from './bills.types';
import { Badge } from '@/components/ui/badge';

/** Em aberto, Vencida, Paga or Paga em 08/10 when the day is kept, Nada a pagar, Dispensada or Sem dados de cobrança. */
export function BillStandingBadge({
  bill: { standing, paidOn, forgivenReason },
}: BillStandingBadgeProps) {
  const variant =
    standing === 'overdue'
      ? 'destructive'
      : standing === 'open'
        ? 'secondary'
        : 'outline';
  return (
    <Badge variant={variant} data-testid="bill-standing">
      {forgivenReason === 'waived'
        ? m.billing_standing_waived()
        : standing === 'paid' && paidOn
          ? m.billing_standing_paid_on({ date: billDay(paidOn) })
          : standingText(standing)}
    </Badge>
  );
}
