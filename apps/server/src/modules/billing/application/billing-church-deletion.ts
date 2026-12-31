import { now } from '@lunalabs/time';
import type { BillingChurchDeletionDependencies } from '../domain/contracts/application/billing-church-deletion';
import type { PaymentProviderName } from '../domain/contracts/infrastructure/payment-provider';
import type { ProviderCleanUpRepository } from '../domain/contracts/infrastructure/provider-clean-up.repository';
import type {
  BeforeChurchDeletedInput,
  IChurchDeletionBilling,
} from '@/modules/core/domain/contracts/application/church-deletion-billing';

/**
 * Billing's answer to a whole Church's deletion (#1545 W8, spec #1551
 * section 11, Q24): in the deletion's transaction it removes what goes with
 * the Church and leaves the provider's clean-up for after the commit. Bills
 * with an amount, forgiven ones too, stay for our books.
 */
export class BillingChurchDeletion implements IChurchDeletionBilling {
  private readonly providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'deleteChurchBilling'
  >;
  private readonly provider: PaymentProviderName | null;

  constructor({
    providerCleanUpRepository,
    provider,
  }: BillingChurchDeletionDependencies) {
    this.providerCleanUpRepository = providerCleanUpRepository;
    this.provider = provider;
  }

  async beforeChurchDeleted({
    churchId,
    tx,
  }: BeforeChurchDeletedInput): Promise<void> {
    await this.providerCleanUpRepository.deleteChurchBilling({
      churchId,
      provider: this.provider,
      at: now(),
      tx,
    });
  }
}
