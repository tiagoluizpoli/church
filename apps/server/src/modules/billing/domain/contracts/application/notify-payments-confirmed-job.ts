import type { AppConfig } from '@church/app-config';
import type { IBillMoneyNotices, InvoiceLink } from './bill-money-notices';
import type { LogError } from './charge-failure-line';
import type { IInvoiceSettingsReader } from './invoice-settings-reader';
import type {
  BillNoticeRepository,
  WaitingPaymentConfirmed,
} from '@/modules/billing/domain/contracts/infrastructure/bill-notice.repository';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface NotifyPaymentsConfirmedJobDependencies {
  /** Null with none: a link can't be read, and the message goes without it. */
  invoiceProvider: Pick<InvoiceProvider, 'provider' | 'read'> | null;
  invoiceSettings: IInvoiceSettingsReader;
  billNoticeRepository: Pick<
    BillNoticeRepository,
    'listWaitingPaymentsConfirmed'
  >;
  /** Taken before the Bill's lock, as every other path takes them. */
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  moneyNotices: Pick<
    IBillMoneyNotices,
    'needsInvoiceLink' | 'sendWaitingPaymentConfirmed'
  >;
  unitOfWork: UnitOfWork;
  policy: Pick<
    AppConfig['billing'],
    'notifyPaymentsConfirmedIntervalMs' | 'providerRunLimitMs'
  >;
  /** The line for each Bill that fails. */
  logError: LogError;
}

export interface WaitingBillInput {
  waiting: WaitingPaymentConfirmed;
}

export interface SendPaymentConfirmedInput extends WaitingBillInput {
  link: InvoiceLink | null;
}
