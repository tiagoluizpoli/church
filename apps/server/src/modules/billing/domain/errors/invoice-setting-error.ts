export interface InvoiceSettingErrorInput {
  /** The settings' names, never what they hold. */
  settings: string[];
}

/** Invoices wait for a setting only the Platform Operator can fix. */
export class InvoiceSettingError extends Error {
  constructor({ settings }: InvoiceSettingErrorInput) {
    super(`Service Invoices wait for: ${settings.join(', ')}.`);
    this.name = 'InvoiceSettingError';
  }
}
