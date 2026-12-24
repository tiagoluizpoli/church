import type { Instant } from '@lunalabs/time';
import type { InvoiceRun } from './invoice-run';
import type { ProviderInvoice } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type {
  InvoiceOfBill,
  ServiceInvoiceRepository,
  StoredServiceInvoice,
} from '@/modules/billing/domain/contracts/infrastructure/service-invoice.repository';
import type { InvoiceRowState } from '@/modules/billing/domain/services/invoice/invoice-answer.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface InvoiceAnswerWriterDependencies {
  serviceInvoiceRepository: Pick<
    ServiceInvoiceRepository,
    'lockBill' | 'listOfBill' | 'saveState'
  >;
  unitOfWork: UnitOfWork;
}

export interface WriteInvoiceAnswerInput {
  row: InvoiceOfBill;
  /** The invoice the row holds, when the same read shows it beside another. */
  own?: ProviderInvoice;
  invoice: ProviderInvoice;
  /** When the call began. */
  readAt: Instant;
  run: InvoiceRun;
}

export interface WriteLockedAnswerInput
  extends Omit<WriteInvoiceAnswerInput, 'run'> {
  /** The caller's transaction, which holds the Bill. */
  tx: TransactionContext;
}

export interface WrittenInvoiceAnswer {
  before: StoredServiceInvoice;
  after: InvoiceRowState;
}

/** The one place a provider's answer reaches a `service_invoice` row. */
export interface IInvoiceAnswerWriter {
  /**
   * Null when it changed nothing: the row is gone, it holds a later answer or
   * another invoice it can't leave, or its Bill has another live row.
   */
  write(input: WriteInvoiceAnswerInput): Promise<WrittenInvoiceAnswer | null>;
  writeLocked(
    input: WriteLockedAnswerInput,
  ): Promise<WrittenInvoiceAnswer | null>;
}
