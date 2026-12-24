import type { fakeProviderInvoice } from '@church/db';
import type {
  ProviderInvoiceId,
  ProviderInvoiceState,
} from '../../domain/contracts/infrastructure/invoice-provider';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DbFakeInvoiceProviderInput {
  db: AnyDrizzleDb;
}

export type FakeInvoiceRow = typeof fakeProviderInvoice.$inferSelect;

export interface FakeInvoiceRowInput {
  row: FakeInvoiceRow;
}

export interface FakeInvoiceTransitionInput {
  invoiceId: ProviderInvoiceId;
  from: ProviderInvoiceState[];
  to: ProviderInvoiceState;
  /** The call's name, for the refusal. */
  call: string;
}
