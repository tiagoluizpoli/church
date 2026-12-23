import type { BillingNotificationRequestSchemas } from '../domain/billing-notification-kinds';
import type { BillingOwnershipTransferDependencies } from '../domain/contracts/application/billing-ownership-transfer';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '../domain/contracts/infrastructure/pix-automatic.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  AfterOwnershipTransferredInput,
  IOwnershipTransferBilling,
} from '@/modules/core/domain/contracts/application/ownership-transfer-billing';

/**
 * Billing's side of a completed Ownership Transfer (spec #1551 section 8,
 * #1305): the new Owner learns a payment method is on file, in the
 * transfer's own transaction. Only an active Pix Automático authorization is
 * a method on file (Q12: no saved card in B3).
 */
export class BillingOwnershipTransfer implements IOwnershipTransferBilling {
  private readonly paymentProvider: Pick<PaymentProvider, 'provider'>;
  private readonly pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'findLiveAuthorization'
  >;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;

  constructor({
    paymentProvider,
    pixAutomaticRepository,
    notifications,
  }: BillingOwnershipTransferDependencies) {
    this.paymentProvider = paymentProvider;
    this.pixAutomaticRepository = pixAutomaticRepository;
    this.notifications = notifications;
  }

  async afterOwnershipTransferred({
    churchId,
    ownerId,
    tx,
  }: AfterOwnershipTransferredInput): Promise<void> {
    const live = await this.pixAutomaticRepository.findLiveAuthorization({
      churchId,
      provider: this.paymentProvider.provider,
      tx,
    });
    if (live?.state !== 'active') return;
    await this.notifications.enqueue({
      tx,
      kind: 'payment_method_on_file',
      to: [{ userId: ownerId, churchId }],
      data: { method: 'pix-automatic' },
    });
  }
}
