import type { Instant } from '@lunalabs/time';
import type {
  PaymentProviderName,
  ProviderCustomerReference,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface DeleteChurchBillingInput {
  churchId: ChurchId;
  /** When the deletion was asked: the clean-up rows' time. */
  at: Instant;
  tx: TransactionContext;
}

export interface ListCleanUpsInput {
  limit: number;
  /** The last row of the batch before; omitted for the first batch. */
  after?: string;
}

/** A customer to delete at the provider; only its reference. */
export interface CustomerCleanUp {
  id: string;
  provider: PaymentProviderName;
  customer: ProviderCustomerReference;
}

export interface RemoveCleanUpInput {
  id: string;
}

/**
 * What a Church deleted whole leaves at the provider (#1545 W8, spec #1551
 * section 11), and the rows that go with it here.
 */
export interface ProviderCleanUpRepository {
  /**
   * Deletes the Church's payment hints, Billed-month rows, then its R$ 0
   * Bills, and its provider customer rows, writing a clean-up row for each
   * customer. Bills with an amount stay.
   */
  deleteChurchBilling(input: DeleteChurchBillingInput): Promise<void>;
  /** Customers still to delete at the provider, by id. */
  listCleanUps(input: ListCleanUpsInput): Promise<CustomerCleanUp[]>;
  /** The call was made: the row goes. */
  removeCleanUp(input: RemoveCleanUpInput): Promise<void>;
}
