import { compareCalendarDays } from '@lunalabs/time';
import type {
  BillStanding,
  BillStandingInput,
  CanPayBillInput,
} from './bill-standing.types';

/**
 * The one place a Bill's standing is decided (#1790; B4's #1808 replaces
 * when it reads Vencida): an unpaid Bill is overdue once its due day has
 * passed, never on the due day itself.
 */
export function billStandingOf({
  status,
  dueOn,
  hasPayer,
  today,
}: BillStandingInput): BillStanding {
  if (status === 'paid') return 'paid';
  if (status !== 'unpaid') return 'nothing-to-pay';
  if (!hasPayer) return 'no-payer';
  return compareCalendarDays({ left: today, right: dueOn }) > 0
    ? 'overdue'
    : 'open';
}

/**
 * Pagar agora: an unpaid Bill with a payable charge, never a R$ 0 or forgiven
 * one. Read from our own rows, with no provider call.
 */
export function canPayBill({
  status,
  totalCentavos,
  hasPayableCharge,
}: CanPayBillInput): boolean {
  return status === 'unpaid' && totalCentavos > 0 && hasPayableCharge;
}
