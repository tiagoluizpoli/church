import type { AppConfig } from '@church/app-config';
import type { IBillMoneyNotices } from './bill-money-notices';
import type { LogError } from './charge-failure-line';
import type {
  BillNoticeRepository,
  BillToTell,
} from '@/modules/billing/domain/contracts/infrastructure/bill-notice.repository';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface NotifyBillsIssuedJobDependencies {
  paymentProvider: Pick<PaymentProvider, 'getPaymentInstructions'>;
  billNoticeRepository: Pick<BillNoticeRepository, 'listBillsToTell'>;
  moneyNotices: Pick<IBillMoneyNotices, 'tellBillIssued' | 'emailBillIssued'>;
  unitOfWork: UnitOfWork;
  policy: Pick<
    AppConfig['billing'],
    'notifyBillsIssuedIntervalMs' | 'providerRunLimitMs'
  >;
  /** The line for each Bill that fails. */
  logError: LogError;
}

export interface TellOneInput {
  bill: BillToTell;
}

export interface EmailOneInput {
  billId: string;
  chargeReference: string;
}
