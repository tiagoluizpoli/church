import type {
  BillStanding,
  BillStandingInput,
  CanPayBillInput,
} from './bill-standing.types';

/**
 * The one place a Bill's standing is decided (#1790): an unpaid Bill reads
 * Vencida when the one overdue rule says so (#1552, O1), never before; one
 * with no payer reads Sem dados de cobrança first.
 */
export function billStandingOf({
  status,
  hasPayer,
  isOverdue,
}: BillStandingInput): BillStanding {
  if (status === 'paid') return 'paid';
  if (status !== 'unpaid') return 'nothing-to-pay';
  if (!hasPayer) return 'no-payer';
  return isOverdue ? 'overdue' : 'open';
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
