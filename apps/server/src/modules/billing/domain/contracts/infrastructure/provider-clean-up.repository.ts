import type { Instant } from '@lunalabs/time';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface DeleteChurchBillingInput {
  churchId: ChurchId;
  /**
   * The configured provider, which may have created a customer we never
   * stored; null with `BILLING_PROVIDER=off`, which creates none.
   */
  provider: PaymentProviderName | null;
  /** When the deletion was asked: the clean-up rows' time. */
  at: Instant;
  tx: TransactionContext;
}

/**
 * What a clean-up row asks of the provider: delete the customers of a Church
 * deleted whole (the reference is its id), cancel a Pix Automático
 * authorization, or cancel a charge.
 */
export type ProviderCleanUpKind =
  | 'delete-church-customers'
  | 'cancel-authorization'
  | 'cancel-charge';

export interface ListCleanUpsInput {
  kind: ProviderCleanUpKind;
  limit: number;
  /** The last row of the batch before; omitted for the first batch. */
  after?: string;
}

/** A call to make at the provider; only a reference, never a payer's data. */
export interface ProviderCleanUp {
  id: string;
  provider: PaymentProviderName;
  /** The deleted Church's id, or the authorization's or the charge's reference. */
  reference: string;
}

export interface QueueCleanUpInput {
  provider: PaymentProviderName;
  kind: ProviderCleanUpKind;
  reference: string;
  at: Instant;
  /** Omitted outside a transaction. */
  tx?: TransactionContext;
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
   * Deletes the Church's payment hints (also those naming one of its
   * charges or authorizations with no Church of their own), Billed-month
   * rows, then its R$ 0 Bills, its pending or active Pix Automático
   * authorizations and its provider customer rows. Writes a clean-up row for
   * each authorization, and one by the Church's id for each provider it may
   * have a customer at: a customer row's, and the configured one. Bills with
   * an amount stay.
   */
  deleteChurchBilling(input: DeleteChurchBillingInput): Promise<void>;
  /** The row's id; null when the same call is queued already. */
  queueCleanUp(input: QueueCleanUpInput): Promise<string | null>;
  /** The calls of that kind still to make at the provider, by id. */
  listCleanUps(input: ListCleanUpsInput): Promise<ProviderCleanUp[]>;
  /** The call was made: the row goes. */
  removeCleanUp(input: RemoveCleanUpInput): Promise<void>;
}
