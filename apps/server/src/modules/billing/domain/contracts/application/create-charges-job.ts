import type { AppConfig } from '@church/app-config';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { LogError } from '@/modules/billing/domain/contracts/application/charge-failure-line';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

export interface CreateChargesJobDependencies {
  paymentProvider: Pick<PaymentProvider, 'minimumChargeCents'>;
  chargeRepository: Pick<ChargeRepository, 'listChargeableBills'>;
  billCharger: IBillCharger;
  policy: Pick<
    AppConfig['billing'],
    'createChargesIntervalMs' | 'providerRunLimitMs'
  >;
  /** One line for each Bill that fails, never the payer or the provider's message. */
  logError: LogError;
}
