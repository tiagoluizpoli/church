import type { Instant } from '@lunalabs/time';
import type { BillPrice } from '@/modules/billing/domain/services/bill/next-bill.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindPriceInEffectInput {
  module: string;
  /** The Member Range's position, from 1. */
  memberRange: number;
  at: Instant;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface ListPricesInput {
  modules: readonly string[];
  tx?: TransactionContext;
}

export interface SavePriceInput {
  module: string;
  /** The Member Range's position, from 1. */
  memberRange: number;
  priceReais: number;
  effectiveFrom: Instant;
  announcedAt: Instant;
  tx: TransactionContext;
}

/** The Price Table, platform data: rows are only ever added. */
export interface PriceTableRepository {
  /**
   * The price in whole reais of the latest row effective at or before `at`,
   * or null with none.
   */
  findPriceInEffect(input: FindPriceInEffectInput): Promise<number | null>;
  /** The latest row effective at or before `at`, or null with none. */
  findRowInEffect(input: FindPriceInEffectInput): Promise<BillPrice | null>;
  /** Every row of these Modules, by effective-from, then by id. */
  listPrices(input: ListPricesInput): Promise<BillPrice[]>;
  /** Adds a row; a row is never edited. */
  savePrice(input: SavePriceInput): Promise<void>;
}
