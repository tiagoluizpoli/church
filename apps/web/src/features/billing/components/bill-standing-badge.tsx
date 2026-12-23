import { standingText } from './bill-text';
import type { BillStandingBadgeProps } from './bills.types';
import { Badge } from '@/components/ui/badge';

/** Em aberto, Vencida, Paga, Nada a pagar or Sem dados de cobrança. */
export function BillStandingBadge({ standing }: BillStandingBadgeProps) {
  const variant =
    standing === 'overdue'
      ? 'destructive'
      : standing === 'open'
        ? 'secondary'
        : 'outline';
  return (
    <Badge variant={variant} data-testid="bill-standing">
      {standingText(standing)}
    </Badge>
  );
}
