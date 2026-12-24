import type { AppConfig } from '@church/app-config';
import type { CalendarDay } from '@lunalabs/time';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { IBillMoneyNotices } from '@/modules/billing/domain/contracts/application/bill-money-notices';
import type { LogError } from '@/modules/billing/domain/contracts/application/charge-failure-line';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type {
  ChargeRepository,
  StoredCharge,
} from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProvider,
  ProviderInstruction,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type {
  PayablePixAutomaticCharge,
  PixAutomaticRepository,
} from '@/modules/billing/domain/contracts/infrastructure/pix-automatic.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface CheckPixAutomaticJobDependencies {
  paymentProvider: Pick<
    PaymentProvider,
    | 'provider'
    | 'minimumChargeCents'
    | 'getInstruction'
    | 'requestRetry'
    | 'getPaymentInstructions'
  >;
  pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'listPayablePixAutomaticCharges' | 'recordFailedAttempts'
  >;
  chargeRepository: Pick<
    ChargeRepository,
    'findPayableCharge' | 'findChargeableBill' | 'lockBill'
  >;
  billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  billCharger: Pick<
    IBillCharger,
    'replaceCharge' | 'cancelCharge' | 'chargeBill'
  >;
  /** #1791's notices: "payment attempt failed" goes through it. */
  moneyNotices: IBillMoneyNotices;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  unitOfWork: UnitOfWork;
  policy: Pick<
    AppConfig['billing'],
    'checkPixAutomaticIntervalMs' | 'pixAutomaticRetryDays'
  >;
  /** One line for each charge that fails, never the payer or the provider's message. */
  logError: LogError;
}

export interface CheckChargeInput {
  payable: PayablePixAutomaticCharge;
}

export interface RefusedAttemptInput {
  payable: PayablePixAutomaticCharge;
  instruction: ProviderInstruction;
  day: CalendarDay;
}

export interface FallBackInput {
  payable: PayablePixAutomaticCharge;
}

export interface ReplaceThenTellInput {
  charge: StoredCharge;
  /** Told once the cancel is confirmed; `isReplaced` is false when the new charge's create failed. */
  tell(input: ReplacedInput): Promise<void>;
}

export interface ReplacedInput {
  isReplaced: boolean;
}

/** What the new charge's create threw, kept to throw after the notice. */
export interface CreateFailure {
  error: unknown;
}

export interface TellAttemptFailedInput {
  payable: PayablePixAutomaticCharge;
  instruction: ProviderInstruction;
  nextAttemptOn: CalendarDay | null;
  paymentUrl: string | null;
}

export interface NextAttemptInput {
  dueOn: CalendarDay;
  /** The refused attempt: 0 on the due day, then each retry. */
  attempt: number;
  day: CalendarDay;
}

export interface PaymentUrlInput {
  billId: string;
}
