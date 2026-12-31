import type { Instant } from '@lunalabs/time';
import type { IInvoiceAnswerWriter } from './invoice-answer-writer';
import type { InvoiceRunInput } from './invoice-sender';
import type {
  InvoiceProvider,
  ProviderInvoice,
} from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type {
  ListOpenInvoicesInput,
  ServiceInvoiceRepository,
  StoredServiceInvoice,
} from '@/modules/billing/domain/contracts/infrastructure/service-invoice.repository';

export interface InvoiceFollowerDependencies {
  invoiceProvider: Pick<
    InvoiceProvider,
    'provider' | 'read' | 'list' | 'cancel'
  >;
  serviceInvoiceRepository: Pick<
    ServiceInvoiceRepository,
    'listOpen' | 'hasAny' | 'findMany' | 'listLiveOfBills'
  >;
  answerWriter: IInvoiceAnswerWriter;
  /** How far back the provider's list is read, in days. */
  listedDays: number;
}

export interface FollowOpenInvoicesInput
  extends InvoiceRunInput,
    Pick<ListOpenInvoicesInput, 'side'> {}

/** Those the provider lists with our prefix, by the row id they name. */
export interface InvoicesOfOursInput {
  ours: { id: string; invoice: ProviderInvoice }[];
}

/** One the provider lists with our prefix, and the row its reference names. */
export interface ListedInvoice {
  invoice: ProviderInvoice;
  row: StoredServiceInvoice | undefined;
}

export interface ListedInvoicesInput extends InvoiceRunInput {
  listed: ListedInvoice[];
}

export interface WriteListedInvoicesInput extends ListedInvoicesInput {
  /** When the list was asked for. */
  readAt: Instant;
}

export interface FollowInvoiceInput extends InvoiceRunInput {
  row: StoredServiceInvoice;
}

/** Follows invoices already at the provider until they are final. */
export interface IInvoiceFollower {
  /**
   * Reads each open invoice again and carries out the cancellation asked for:
   * those sent, or asked to be cancelled, in the last 24 hours, or before.
   */
  followOpen(input: FollowOpenInvoicesInput): Promise<void>;
  /**
   * Reads what the provider issued lately, to catch a later change, and notes
   * the live ones we don't know and the Bills with two.
   */
  checkListed(input: InvoiceRunInput): Promise<void>;
}
