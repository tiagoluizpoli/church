import type { ListWaitingPaymentsConfirmedInput } from '@/modules/billing/domain/contracts/infrastructure/bill-notice.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleBillNoticeRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ReadWaitingPaymentsConfirmedInput
  extends ListWaitingPaymentsConfirmedInput {
  /** One Bill only; every one without it. */
  billId?: string;
  tx?: TransactionContext;
}
