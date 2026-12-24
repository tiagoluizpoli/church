import type { InvoiceTaxValues } from '@/modules/billing/domain/services/invoice/invoice-settings.types';

/**
 * Tax values made up for tests: none is a real code or rate, and none is a
 * suggestion. The real ones are the accountant's (#1556).
 */
export const MADE_UP_TAX_VALUES: InvoiceTaxValues = {
  serviceCode: 'MADE-UP-CODE',
  serviceName: 'Made-up service',
  retainIss: false,
  issRate: 11.5,
  otherRates: { pis: 12.5, cofins: null, csll: null, inss: null, ir: 13.5 },
  optionalCodes: { nbsCode: 'MADE-UP-NBS' },
};
