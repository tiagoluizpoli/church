import type {
  IInvoiceSettingsReader,
  InvoiceSettingsReaderDependencies,
} from '../domain/contracts/application/invoice-settings-reader';
import { readInvoiceSettings } from '../domain/services/invoice/invoice-settings';
import type { InvoiceSettings } from '../domain/services/invoice/invoice-settings.types';
import type { FindPlatformSettingInput } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';

export class InvoiceSettingsReader implements IInvoiceSettingsReader {
  private readonly provider: InvoiceSettingsReaderDependencies['provider'];
  private readonly platformSettingsRepository: InvoiceSettingsReaderDependencies['platformSettingsRepository'];

  constructor({
    provider,
    platformSettingsRepository,
  }: InvoiceSettingsReaderDependencies) {
    this.provider = provider;
    this.platformSettingsRepository = platformSettingsRepository;
  }

  async read(input: FindPlatformSettingInput): Promise<InvoiceSettings> {
    const { opensOn, taxValues } =
      await this.platformSettingsRepository.findInvoiceSettings(input);
    return readInvoiceSettings({
      provider: this.provider,
      storedOpensOn: opensOn,
      storedTaxValues: taxValues,
    });
  }
}
