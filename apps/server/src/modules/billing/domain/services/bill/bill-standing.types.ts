import type { CalendarDay } from '@lunalabs/time';

/** A stored Bill status (spec #1551, section 3). Overdue is never stored. */
export type StoredBillStatus =
  | 'unpaid'
  | 'paid'
  | 'nothing-to-pay'
  | 'forgiven';

/**
 * How a Bill reads to the Church: Em aberto, Vencida, Paga, Nada a pagar
 * (R$ 0 or forgiven, N1) or Sem dados de cobrança (an unpaid Bill with no
 * payer, Q3).
 */
export type BillStanding =
  | 'open'
  | 'overdue'
  | 'paid'
  | 'nothing-to-pay'
  | 'no-payer';

export interface BillStandingInput {
  status: StoredBillStatus;
  dueOn: CalendarDay;
  /** The Bill has a payer snapshot. */
  hasPayer: boolean;
  /** Today, in the Church's time zone. */
  today: CalendarDay;
}

export interface CanPayBillInput {
  status: StoredBillStatus;
  totalCentavos: number;
  /** The Bill has a payable charge at the provider. */
  hasPayableCharge: boolean;
}
