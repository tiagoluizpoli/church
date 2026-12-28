import type { bill } from '@church/db';
import type { SQL } from 'drizzle-orm';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleBillRepositoryInput {
  db: AnyDrizzleDb;
}

export interface PayerColumnsOfInput {
  payer: BillingProfile;
}

/** The payer snapshot's columns of a `bill` row. */
export type BillPayerColumns = Pick<
  typeof bill.$inferInsert,
  | 'payerLegalName'
  | 'payerDocumentType'
  | 'payerDocument'
  | 'payerEmail'
  | 'payerStreet'
  | 'payerNumber'
  | 'payerComplement'
  | 'payerBairro'
  | 'payerCity'
  | 'payerUf'
  | 'payerCep'
>;

export interface ReadChurchBillsInput {
  where: SQL | undefined;
  /** Omitted: every one. */
  limit?: number;
  tx?: TransactionContext;
}
