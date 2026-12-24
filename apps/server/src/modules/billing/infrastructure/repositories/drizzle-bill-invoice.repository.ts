import { bill, serviceInvoice } from '@church/db';
import { fromDate } from '@lunalabs/time';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type {
  BillInvoiceFacts,
  BillInvoiceRepository,
  HasServiceInvoiceInput,
  ListBillInvoiceFactsInput,
} from '../../domain/contracts/infrastructure/bill-invoice.repository';
import type { DrizzleBillInvoiceRepositoryInput } from './drizzle-bill-invoice.repository.types';
import {
  BILL_INVOICE_FIRST,
  billQualifiesForInvoice,
} from './invoice-conditions';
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
    // Each Bill's invoice: the first row of its id.
    // list-order: BILL_INVOICE_FIRST ends in the row's id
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
      .orderBy(asc(bill.id), BILL_INVOICE_FIRST);
    return rows.map(
      ({ billId, billStatus, qualifies: isQualifying, invoice }) => ({
        billId,
        isBillPaid: billStatus === 'paid',
        qualifies: isQualifying,
        invoice: invoice && {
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
