import type { CalendarDay } from '@lunalabs/time';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

export interface ReadInvoiceSettingsInput {
  /** The configured provider; null with none. */
  provider: PaymentProviderName | null;
  /** The raw `billing_invoices_from` value; undefined when unset. */
  storedOpensOn: unknown;
  /** The raw `billing_invoice_tax_values` value; undefined when unset. */
  storedTaxValues: unknown;
}

/** The accountant's values. Rates are percentages: 2 means 2%. */
export interface InvoiceTaxValues {
  serviceCode: string;
  serviceName: string;
  /** Only `false`: withheld ISS is a ticket of its own (#1553, A1). */
  retainIss: false;
  issRate: number;
  otherRates: InvoiceOtherRates;
  optionalCodes: InvoiceOptionalCodes;
}

/** Each a rate, or null to leave it out of the invoice. */
export interface InvoiceOtherRates {
  pis: number | null;
  cofins: number | null;
  csll: number | null;
  inss: number | null;
  ir: number | null;
}

/** Each is sent only when present. */
export interface InvoiceOptionalCodes {
  nbsCode?: string;
  taxSituationCode?: string;
  taxClassificationCode?: string;
  operationIndicatorCode?: string;
  federalServiceTaxCode?: string;
}

/** A setting the operator must fix: its name and why, never what it holds. */
export interface InvoiceSettingProblem {
  setting: string;
  why: string;
}

export type InvoiceSettings = InvoicesOn | InvoicesOff;

export interface InvoicesOn {
  isOn: true;
  provider: PaymentProviderName;
  opensOn: CalendarDay;
  taxValues: InvoiceTaxValues;
  startDateProblem: null;
  taxValueProblems: InvoiceSettingProblem[];
}

export interface InvoicesOff {
  isOn: false;
  provider: PaymentProviderName | null;
  /** Null when unset, which only means off, or when malformed. */
  opensOn: CalendarDay | null;
  /** Null when incomplete: `taxValueProblems` names each value. */
  taxValues: InvoiceTaxValues | null;
  /** Set only for a malformed start date, never for a missing one. */
  startDateProblem: InvoiceSettingProblem | null;
  taxValueProblems: InvoiceSettingProblem[];
}

export interface InvoiceStartDate {
  opensOn: CalendarDay | null;
  startDateProblem: InvoiceSettingProblem | null;
}

export interface InvoiceTaxValuesRead {
  taxValues: InvoiceTaxValues | null;
  taxValueProblems: InvoiceSettingProblem[];
}

export interface StoredInvoiceSettingInput {
  stored: unknown;
}
