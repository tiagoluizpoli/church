import type { bill, serviceInvoice } from '@church/db';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleServiceInvoiceRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ServiceInvoiceRowInput {
  row: typeof serviceInvoice.$inferSelect;
}

export interface OptionalDateInput {
  date: Date | null;
}

export interface BillPayerInput {
  row: typeof bill.$inferSelect;
}
