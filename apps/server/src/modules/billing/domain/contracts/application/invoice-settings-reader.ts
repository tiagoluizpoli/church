import type { InvoiceSettings } from '../../services/invoice/invoice-settings.types';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type {
  FindPlatformSettingInput,
  PlatformSettingsRepository,
} from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';

export interface InvoiceSettingsReaderDependencies {
  /** The invoice provider's name; null with none. */
  provider: PaymentProviderName | null;
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findInvoiceSettings'
  >;
}

/**
 * Whether Service Invoices are on, and with which values: the one place that
 * answers it (spec #1553, section 2). Read each time, never cached.
 */
export interface IInvoiceSettingsReader {
  read(input: FindPlatformSettingInput): Promise<InvoiceSettings>;
}
