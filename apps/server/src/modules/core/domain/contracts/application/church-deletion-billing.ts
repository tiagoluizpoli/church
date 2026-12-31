import type { ChurchId } from '../../branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** Asked inside the transaction that deletes the Church, before its row goes. */
export interface BeforeChurchDeletedInput {
  churchId: ChurchId;
  tx: TransactionContext;
}

/**
 * Account deletion's billing extension point (#1545 W8, ADR-0022): what the
 * deletion of a whole Church asks Billing, which implements it, so Core
 * imports nothing from Billing.
 */
export interface IChurchDeletionBilling {
  /**
   * Before this Church is deleted whole (spec #1551 section 11): Billing
   * deletes the Church's payment hints, its Billed-month rows and then its
   * R$ 0 Bills, its provider customer rows and its live authorization rows.
   * It leaves clean-up rows holding only the authorization's reference or
   * the Church's ID, for `billing.clean-provider` to cancel the
   * authorization and delete every customer the provider holds for the
   * Church after the commit.
   * Bills with an amount, forgiven ones too, stay with their lines and payer
   * snapshot; the Church's deletion clears their link.
   */
  beforeChurchDeleted(input: BeforeChurchDeletedInput): Promise<void>;
}
