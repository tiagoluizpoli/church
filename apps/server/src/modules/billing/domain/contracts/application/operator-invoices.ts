import type { CalendarDay } from '@lunalabs/time';
import type { IInvoiceSettingsReader } from './invoice-settings-reader';
import type { BillRepository } from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type {
  OperatorInvoiceBill,
  ServiceInvoiceRepository,
  StoredServiceInvoice,
} from '@/modules/billing/domain/contracts/infrastructure/service-invoice.repository';
import type { ServiceInvoiceState } from '@/modules/billing/domain/services/invoice/invoice-answer.types';
import type { OperatorInvoiceRefusal } from '@/modules/billing/domain/services/invoice/operator-invoice-refusal.types';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { OperatorActionRepository } from '@/modules/core/domain/contracts/infrastructure/operator-action.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ChurchMonthTarget {
  churchSlug: string;
  /** The month's 1st. */
  month: CalendarDay;
}

/** The only way to a deleted Church's Bill. */
export interface BillTarget {
  billId: string;
}

export interface OperatorRequest {
  operatorId: string;
  reason: string;
  /** False previews: the same checks, and nothing written. */
  confirm: boolean;
}

export interface InvoiceRequest extends OperatorRequest {
  target: ChurchMonthTarget | BillTarget;
}

/** The Bill and its invoice as the command found them, under the Bill's lock. */
export interface InvoiceRequestFacts {
  bill: OperatorInvoiceBill;
  /** Null: the Bill never had one. */
  invoiceState: ServiceInvoiceState | null;
}

export interface InvoiceRequestAccepted {
  kind: 'preview' | 'requested';
  facts: InvoiceRequestFacts;
}

export interface InvoiceRequestRefused {
  kind: 'refused';
  refusal: OperatorInvoiceRefusal;
  /** Null when no Bill was read. */
  facts: InvoiceRequestFacts | null;
}

export type InvoiceRequestOutcome =
  | InvoiceRequestAccepted
  | InvoiceRequestRefused;

/** One Bill of `--all-refused`; a failed one was left as it was. */
export interface RefusedBillResult {
  billId: string;
  outcome: InvoiceRequestOutcome | { kind: 'failed'; cause: string };
}

export type AllRefusedOutcome =
  | { kind: 'refused'; refusal: OperatorInvoiceRefusal }
  | { kind: 'asked'; results: RefusedBillResult[] };

export interface OperatorInvoicesDependencies {
  invoiceSettings: IInvoiceSettingsReader;
  churchRepository: Pick<ChurchRepository, 'getBySlug'>;
  billRepository: Pick<BillRepository, 'findChurchBillOfMonth'>;
  serviceInvoiceRepository: ServiceInvoiceRepository;
  operatorActions: Pick<OperatorActionRepository, 'record'>;
  unitOfWork: UnitOfWork;
}

export interface IOperatorInvoices {
  /** Adds a `waiting` row for a paid Bill with no live invoice; the job sends it. */
  issue(input: InvoiceRequest): Promise<InvoiceRequestOutcome>;
  /** `issue` on every paid Bill whose invoice is refused, each on its own. */
  issueAllRefused(input: OperatorRequest): Promise<AllRefusedOutcome>;
  /** Records the one cancellation request of an authorised invoice; the job asks. */
  cancel(input: InvoiceRequest): Promise<InvoiceRequestOutcome>;
}

/** The provider to ask, or why none can be. */
export type InvoiceReadiness =
  | { configured: PaymentProviderName; refusal: null }
  | { refusal: OperatorInvoiceRefusal };

export interface BillIdOfInput {
  target: ChurchMonthTarget | BillTarget;
}

export interface BillRequest extends OperatorRequest {
  billId: string;
  configured: PaymentProviderName;
}

export interface LockedBillInput {
  billId: string;
  tx: TransactionContext;
}

export interface LockedBill {
  bill: OperatorInvoiceBill;
  invoice: StoredServiceInvoice | null;
}
