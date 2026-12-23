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

/** What a clean-up row asks of the provider. */
export type ProviderCleanUpKind = 'delete-customer' | 'cancel-authorization';

export interface ListCleanUpsInput {
  kind: ProviderCleanUpKind;
  limit: number;
  /** The last row of the batch before; omitted for the first batch. */
  after?: string;
}

/** A customer to delete, or an authorization to cancel, at the provider; only its reference. */
export interface ProviderCleanUp {
  id: string;
  provider: PaymentProviderName;
  /** The customer's reference, or the Pix Automático authorization's. */
  reference: ProviderCustomerReference;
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
   * Bills, its pending or active Pix Automático authorizations and its
   * provider customer rows, writing a clean-up row for each authorization
   * and each customer. Bills with an amount stay.
   */
  deleteChurchBilling(input: DeleteChurchBillingInput): Promise<void>;
  /** The calls of that kind still to make at the provider, by id. */
  listCleanUps(input: ListCleanUpsInput): Promise<ProviderCleanUp[]>;
  /** The call was made: the row goes. */
  removeCleanUp(input: RemoveCleanUpInput): Promise<void>;
}
