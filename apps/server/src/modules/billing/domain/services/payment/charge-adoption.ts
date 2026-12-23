import type {
  ChargeAdoptionAnomaly,
  ChargeAdoptionAnomalyInput,
} from './charge-payment.types';

/**
 * A charge we never kept is kept for the Bill it names only when it is the
 * customer's we hold for the Bill's Church, for the Bill's total. Null when
 * it may be kept; otherwise why not.
 */
export function chargeAdoptionAnomalyOf({
  churchId,
  ourCustomer,
  totalCentavos,
  customer,
  amountCents,
}: ChargeAdoptionAnomalyInput): ChargeAdoptionAnomaly | null {
  if (churchId === null) return 'church-gone';
  if (ourCustomer === null || ourCustomer !== customer) return 'other-customer';
  if (amountCents !== totalCentavos) return 'other-amount';
  return null;
}
