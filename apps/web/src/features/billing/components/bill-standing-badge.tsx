import { m } from '@church/i18n/messages';
import { standingText } from './bill-text';
import type { BillStandingBadgeProps } from './bills.types';
import { Badge } from '@/components/ui/badge';

/** Em aberto, Vencida, Paga, Nada a pagar, Dispensada or Sem dados de cobrança. */
export function BillStandingBadge({
  bill: { standing, forgivenReason },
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
        : standingText(standing)}
    </Badge>
  );
}
