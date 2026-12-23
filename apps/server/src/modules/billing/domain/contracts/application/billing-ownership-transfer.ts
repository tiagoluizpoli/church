import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '@/modules/billing/domain/contracts/infrastructure/pix-automatic.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';

export interface BillingOwnershipTransferDependencies {
  paymentProvider: Pick<PaymentProvider, 'provider'>;
  pixAutomaticRepository: Pick<PixAutomaticRepository, 'findLiveAuthorization'>;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
}
