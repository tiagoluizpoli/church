import { priceTable } from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, desc, eq, lte } from 'drizzle-orm';
import type {
  FindPriceInEffectInput,
  PriceTableRepository,
} from '../../domain/contracts/infrastructure/price-table.repository';
import type { DrizzlePriceTableRepositoryInput } from './drizzle-price-table.repository.types';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzlePriceTableRepository implements PriceTableRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzlePriceTableRepositoryInput) {
    this.db = db;
  }

  async findPriceInEffect({
    module,
    memberRange,
    at,
    tx,
  }: FindPriceInEffectInput): Promise<number | null> {
    const atDate = toDate({ instant: at });
    // One row per Module, Range and effective-from; the id only fixes the order.
    const [row] = await getClient({ db: this.db, tx })
      .select({ priceReais: priceTable.priceReais })
      .from(priceTable)
      .where(
        and(
          eq(priceTable.module, module),
          eq(priceTable.memberRange, memberRange),
          lte(priceTable.effectiveFrom, atDate),
        ),
      )
      .orderBy(desc(priceTable.effectiveFrom), desc(priceTable.id))
      .limit(1);
    return row?.priceReais ?? null;
  }
}
