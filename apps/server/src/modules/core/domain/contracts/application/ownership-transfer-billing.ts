import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** Asked inside the transaction that completes the transfer. */
export interface AfterOwnershipTransferredInput {
  churchId: ChurchId;
  /** The new Owner. */
  ownerId: UserId;
  tx: TransactionContext;
}

/**
 * The Ownership Transfer's billing extension point (ADR-0022): what a
 * completed transfer asks Billing, which implements it, so Core imports
 * nothing from Billing.
 */
export interface IOwnershipTransferBilling {
  /**
   * After the transfer took effect (spec #1551 section 8): Billing tells the
   * new Owner a payment method is on file, and that they can replace it,
   * while the Church has one. It says nothing while none is.
   */
  afterOwnershipTransferred(
    input: AfterOwnershipTransferredInput,
  ): Promise<void>;
}
