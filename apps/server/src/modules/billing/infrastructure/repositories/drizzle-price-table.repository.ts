import { priceTable } from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import type {
  FindPriceInEffectInput,
  ListPricesInput,
  PriceTableRepository,
  SavePriceInput,
} from '../../domain/contracts/infrastructure/price-table.repository';
import type { BillPrice } from '../../domain/services/bill/next-bill.types';
import type { DrizzlePriceTableRepositoryInput } from './drizzle-price-table.repository.types';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzlePriceTableRepository implements PriceTableRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzlePriceTableRepositoryInput) {
    this.db = db;
  }

  async findPriceInEffect(
    input: FindPriceInEffectInput,
  ): Promise<number | null> {
    return (await this.findRowInEffect(input))?.priceReais ?? null;
  }

  async findRowInEffect({
    module,
    memberRange,
    at,
    tx,
  }: FindPriceInEffectInput): Promise<BillPrice | null> {
    const atDate = toDate({ instant: at });
    // One row per Module, Range and effective-from; the id only fixes the order.
    const [row] = await getClient({ db: this.db, tx })
      .select({
        module: priceTable.module,
        memberRange: priceTable.memberRange,
        priceReais: priceTable.priceReais,
        effectiveFrom: priceTable.effectiveFrom,
      })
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
    return row
      ? { ...row, effectiveFrom: fromDate({ date: row.effectiveFrom }) }
      : null;
  }

  async listPrices({ modules, tx }: ListPricesInput): Promise<BillPrice[]> {
    if (modules.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select({
        module: priceTable.module,
        memberRange: priceTable.memberRange,
        priceReais: priceTable.priceReais,
        effectiveFrom: priceTable.effectiveFrom,
      })
      .from(priceTable)
      .where(inArray(priceTable.module, [...modules]))
      .orderBy(asc(priceTable.effectiveFrom), asc(priceTable.id));
    return rows.map(({ effectiveFrom, ...row }) => ({
      ...row,
      effectiveFrom: fromDate({ date: effectiveFrom }),
    }));
  }

  async savePrice({
    module,
    memberRange,
    priceReais,
    effectiveFrom,
    announcedAt,
    tx,
  }: SavePriceInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(priceTable)
      .values({
        module,
        memberRange,
        priceReais,
        effectiveFrom: toDate({ instant: effectiveFrom }),
        announcedAt: toDate({ instant: announcedAt }),
      });
  }
}
