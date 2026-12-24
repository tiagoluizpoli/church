import { bill, serviceInvoice } from '@church/db';
import { fromDate } from '@lunalabs/time';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  BillInvoiceFacts,
  BillInvoiceRepository,
  HasServiceInvoiceInput,
  ListBillInvoiceFactsInput,
} from '../../domain/contracts/infrastructure/bill-invoice.repository';
import type { DrizzleBillInvoiceRepositoryInput } from './drizzle-bill-invoice.repository.types';
import { billQualifiesForInvoice } from './invoice-conditions';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleBillInvoiceRepository implements BillInvoiceRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillInvoiceRepositoryInput) {
    this.db = db;
  }

  async listFacts({
    churchId,
    billIds,
    opensOn,
  }: ListBillInvoiceFactsInput): Promise<BillInvoiceFacts[]> {
    if (billIds.length === 0) return [];
    const qualifies = opensOn
      ? billQualifiesForInvoice({ opensOn })
      : sql<boolean>`false`;
    // The newest try of each Bill: the first row of its id.
    const rows = await this.db
      .selectDistinctOn([bill.id], {
        billId: bill.id,
        billStatus: bill.status,
        qualifies,
        invoice: {
          state: serviceInvoice.state,
          createdAt: serviceInvoice.createdAt,
          provider: serviceInvoice.provider,
          providerInvoiceId: serviceInvoice.providerInvoiceId,
        },
      })
      .from(bill)
      .leftJoin(serviceInvoice, eq(serviceInvoice.billId, bill.id))
      .where(and(eq(bill.churchId, churchId), inArray(bill.id, billIds)))
      .orderBy(
        asc(bill.id),
        desc(serviceInvoice.createdAt),
        desc(serviceInvoice.id),
      );
    return rows.map(
      ({ billId, billStatus, qualifies: isQualifying, invoice }) => ({
        billId,
        isBillPaid: billStatus === 'paid',
        qualifies: isQualifying,
        newest: invoice && {
          ...invoice,
          createdAt: fromDate({ date: invoice.createdAt }),
        },
      }),
    );
  }

  async hasAny({ churchId }: HasServiceInvoiceInput): Promise<boolean> {
    const rows = await this.db
      .select({ id: serviceInvoice.id })
      .from(serviceInvoice)
      .innerJoin(bill, eq(bill.id, serviceInvoice.billId))
      .where(eq(bill.churchId, churchId))
      .limit(1);
    return rows.length > 0;
  }
}
