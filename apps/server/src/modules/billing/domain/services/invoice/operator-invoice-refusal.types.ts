import type { Instant } from '@lunalabs/time';
import type {
  InvoiceRowState,
  ServiceInvoiceState,
} from './invoice-answer.types';
import type { InvoiceSettingProblem } from './invoice-settings.types';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { StoredBillStatus } from '@/modules/billing/domain/services/bill/bill-standing.types';

/** Why a Bill was forgiven; null when it wasn't. */
export type ForgivenReason = 'waived' | 'below_minimum' | null;

/** What the operator's invoice commands ask of a Bill: whether it has a payer, never who. */
export interface AskedBill {
  status: StoredBillStatus;
  forgivenReason: ForgivenReason;
  totalCentavos: number;
  hasPayer: boolean;
}

/** One try at the Bill's invoice, as the commands read it. */
export interface AskedInvoice
  extends Pick<
    InvoiceRowState,
    'state' | 'cancelRequestedAt' | 'cancelDeniedAt'
  > {
  provider: PaymentProviderName;
}

/** Why a command changed nothing. */
export type OperatorInvoiceRefusal =
  | { kind: 'no-provider' }
  | { kind: 'incomplete-tax-values'; problems: InvoiceSettingProblem[] }
  | { kind: 'no-bill' }
  | {
      kind: 'not-paid';
      status: StoredBillStatus;
      forgivenReason: ForgivenReason;
    }
  | { kind: 'live'; state: ServiceInvoiceState }
  | {
      kind: 'other-provider';
      invoiceProvider: PaymentProviderName;
      configured: PaymentProviderName;
    }
  | { kind: 'no-payer' }
  | { kind: 'no-invoice' }
  | { kind: 'not-authorised'; state: ServiceInvoiceState }
  | { kind: 'cancellation-asked'; at: Instant }
  | { kind: 'cancellation-denied' };

export interface IssueRefusalOfInput {
  bill: AskedBill;
  /** The Bill's invoice: its live row, else its newest. */
  invoice: AskedInvoice | null;
  /** Every try of the Bill, `invoice` too. */
  tries: AskedInvoice[];
  configured: PaymentProviderName;
}

export interface CancelRefusalOfInput {
  /** The Bill's invoice: its live row, else its newest. */
  invoice: AskedInvoice | null;
  configured: PaymentProviderName;
}
