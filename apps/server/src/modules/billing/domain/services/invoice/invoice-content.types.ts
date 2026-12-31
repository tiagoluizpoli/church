import type { CalendarDay } from '@lunalabs/time';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';
import type { InvoicePayer } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { InvoiceOrigin } from '@/modules/billing/domain/services/invoice/invoice-decision.types';

export interface InvoiceObservationsInput {
  /** The Bill's month, its 1st. */
  month: CalendarDay;
}

export interface InvoiceDescriptionInput extends InvoiceObservationsInput {
  /** In pt-BR, one per Bill line; a repeated one is named once. */
  moduleNames: string[];
}

export interface InvoicePayerInput {
  /** The Bill's payer snapshot. */
  snapshot: InvoicePayer;
  /** The Church's current Billing Profile; null with none, or no Church. */
  profile: BillingProfile | null;
  origin: InvoiceOrigin;
  /** The Bill had an invoice before. */
  isReplacement: boolean;
}
