import type { InvoiceSettings } from './invoice-settings.types';
import type { QualifiesForInvoiceInput } from './qualifying-bill.types';

/** Who asked for the invoice: the issuing job or the Platform Operator. */
export type InvoiceOrigin = 'job' | 'operator';

/**
 * `send`: it may be created now. `wait`: it is wanted, and a setting is
 * missing or wrong. `never`: it is not wanted as things stand.
 */
export type InvoiceSendDecision = 'send' | 'wait' | 'never';

export interface DecideInvoiceSendInput {
  origin: InvoiceOrigin;
  bill: Omit<QualifiesForInvoiceInput, 'opensOn'>;
  settings: InvoiceSettings;
}
