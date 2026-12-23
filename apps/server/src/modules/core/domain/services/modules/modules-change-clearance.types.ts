import type { ChurchId } from '../../branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

declare const clearanceBrand: unique symbol;

/**
 * The proof that Billing was asked "before this Church's Modules change" and
 * answered ready (spec #1551, section 4; ADR-0029). Every write of a Church's
 * Modules requires it, for that Church, in that transaction.
 */
export interface ModulesChangeClearance {
  readonly [clearanceBrand]: 'modules-change';
  readonly churchId: ChurchId;
}

export interface ClearModulesChangeInput {
  churchId: ChurchId;
  /** The change's transaction: the clearance holds in it only. */
  tx: TransactionContext;
}

export interface AssertModulesChangeClearedInput {
  clearance: ModulesChangeClearance;
  churchId: ChurchId;
  tx: TransactionContext;
}

/** Why a Church's Modules can't change now; it is the refusal's code. */
export type ModulesChangeRefusalReason = 'BILL_PRICE_MISSING';
