import type { Instant } from '@lunalabs/time';
import type { IInvoiceAnswerWriter } from './invoice-answer-writer';
import type { InvoiceRun } from './invoice-run';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';
import type { BillingProfileRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-profile.repository';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type {
  InvoiceBill,
  InvoiceOfBill,
  ServiceInvoiceRepository,
  StoredServiceInvoice,
} from '@/modules/billing/domain/contracts/infrastructure/service-invoice.repository';
import type { InvoiceSendDecision } from '@/modules/billing/domain/services/invoice/invoice-decision.types';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface InvoiceSenderDependencies {
  invoiceProvider: InvoiceProvider;
  serviceInvoiceRepository: ServiceInvoiceRepository;
  billingProfileRepository: Pick<BillingProfileRepository, 'find'>;
  answerWriter: IInvoiceAnswerWriter;
  unitOfWork: UnitOfWork;
  /** A Module's name as Módulos shows it, in pt-BR, by its prefix. */
  moduleNameOf: (module: string) => string;
}

export interface InvoiceRunInput {
  run: InvoiceRun;
}

export interface SendInvoiceInput extends InvoiceRunInput {
  row: InvoiceOfBill;
}

/** A `waiting` row this try holds, and the Bill as it stood then. */
export interface InvoiceTry {
  row: StoredServiceInvoice;
  /** The Bill's other tries, oldest first. */
  older: StoredServiceInvoice[];
  bill: InvoiceBill;
  profile: BillingProfile | null;
  decision: InvoiceSendDecision;
  /** When this try took the row; null while an earlier try still may. */
  claimedAt: Instant | null;
}

export interface InvoiceTryInput extends InvoiceRunInput {
  held: InvoiceTry;
}

export interface ClaimedTryInput {
  held: InvoiceTry;
  claimedAt: Instant;
}

export interface ClaimedTryInRunInput
  extends ClaimedTryInput,
    InvoiceRunInput {}

export interface OlderInvoiceInput {
  row: StoredServiceInvoice;
}

/** Turns qualifying Bills into `waiting` rows, and those into invoices. */
export interface IInvoiceSender {
  /** Adds a row for each Bill the job must invoice; only while invoices are on. */
  addDue(input: InvoiceRunInput): Promise<void>;
  /** One try at each `waiting` row, the operator's too. */
  sendWaiting(input: InvoiceRunInput): Promise<void>;
}
