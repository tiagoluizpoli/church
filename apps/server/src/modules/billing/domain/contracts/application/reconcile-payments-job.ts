import type { AppConfig } from '@church/app-config';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { LogError } from '@/modules/billing/domain/contracts/application/charge-failure-line';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { IPixAutomaticManager } from '@/modules/billing/domain/contracts/application/pix-automatic-manager';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '@/modules/billing/domain/contracts/infrastructure/pix-automatic.repository';

export interface ReconcilePaymentsJobDependencies {
  paymentProvider: PaymentProvider;
  chargeRepository: Pick<
    ChargeRepository,
    'listPayableCharges' | 'listChargeableBills' | 'listCancelledCharges'
  >;
  billCharger: IBillCharger;
  paymentApplier: IPaymentApplier;
  pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'listLiveAuthorizations'
  >;
  /** Each live authorization is read again through here. */
  pixAutomaticManager: Pick<IPixAutomaticManager, 'refreshAuthorization'>;
  policy: Pick<
    AppConfig['billing'],
    'reconcileIntervalMs' | 'reconcileReversalDays'
  >;
  /** One line for each Bill or charge that fails, as billing.create-charges. */
  logError: LogError;
}

export interface ReconcileStepInput {
  /** Each failure, so one Bill never stops the others. */
  failures: unknown[];
}
