import type { AppConfig } from '@church/app-config';
import type { CalendarDay } from '@lunalabs/time';
import type { BillingNotificationRequestDataOf } from '../../billing-notification-kinds';
import type { BillingTransactionalPayload } from '../../billing-transactional-email';
import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { BillNoticeRepository } from '@/modules/billing/domain/contracts/infrastructure/bill-notice.repository';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { BillingEmailPayload } from '@/modules/billing/domain/contracts/infrastructure/billing-email-sender';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  EmailMessageHandler,
  NotificationKindHandler,
} from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { EmailPreparer } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type {
  BillingTransactionalOutboxMessage,
  OutboxMessage,
} from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { RetentionWarning } from '@/modules/core/domain/entities/church-module';
import type { CorePermissionQuestion } from '@/modules/core/domain/permissions/core-access';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/**
 * Billing's kinds, filed under Faturamento; each runs whatever a Module's state.
 * Those sent to the Owner and Finance reach only who may still see the bills.
 */
export interface IBillingNotificationKinds {
  notificationKinds(): NotificationKindHandler<ChurchRecipient>[];
  /** `billing.transactional`: the Transactional emails to the Billing Profile's email. */
  emailMessageKinds(): EmailMessageHandler<OutboxMessage>[];
}

export interface BillingNotificationKindsDependencies {
  /** The Church's name, read at delivery. */
  churchRepository: ChurchRepository;
  /** Whose stored bell counts a retention warning: the Owner's. */
  billingAudienceRepository: Pick<BillingAudienceRepository, 'listOwners'>;
  /** The Module's record a retention warning is of, and its mark that it counted (spec #1555). */
  churchModuleRepository: Pick<
    ChurchModuleRepository,
    'list' | 'saveRetentionWarningCounted'
  >;
  /** The retention period, for the day a warning names. */
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findModuleRetentionSettings'
  >;
  /** Whether a Bill is overdue, and its Lock day, as a notice is delivered. */
  billingStanding: Pick<IBillingStanding, 'hasOverdueBill' | 'getStanding'>;
  /** A Transactional email's Bill and payable charge, read before each attempt. */
  chargeRepository: Pick<
    ChargeRepository,
    'findChurchBill' | 'findPayableCharge'
  >;
  /** Replaces a Transactional email whose link is an old charge's. */
  billNoticeRepository: Pick<
    BillNoticeRepository,
    'lockBillNotice' | 'clearIssuedEmailed' | 'enqueueTransactionalEmail'
  >;
  /** Renders a Transactional email before its first attempt. */
  emailPreparer: EmailPreparer;
  /** The Church's language, until a Church or person has its own. */
  defaultLocale: AppConfig['defaultLocale'];
  /** The web app's address: the money emails' button opens Faturamento. */
  webBaseUrl: string;
  /** Asks, at each delivery, who may still see the bills, or manage Modules. */
  authorityManager: BillingNoticeAuthority;
}

export type BillingNoticeAuthority = Pick<
  IAuthorityManager<BillingPermissionQuestion | CorePermissionQuestion>,
  'decidePermission'
>;

/** The two bells that also reach who only manages the Church's Modules. */
export type AudienceBellData =
  | BillingNotificationRequestDataOf<'module_turned_off'>
  | BillingNotificationRequestDataOf<'billing_lock_applied'>;

export interface AudienceOfInput {
  to: ChurchRecipient;
  /** Whom the copy was queued for. */
  audience: AudienceBellData['audience'];
}

/** What a retention warning says as it is delivered. */
export interface RetentionWarningNow {
  churchName: string;
  deletionOn: CalendarDay;
  hasOverdueBill: boolean;
}

export interface RetentionWarningNowInput {
  to: ChurchRecipient;
  data: BillingNotificationRequestDataOf<'module_data_deletion_soon'>;
  warning: RetentionWarning;
}

export interface TransactionalFateInput {
  message: BillingTransactionalOutboxMessage;
  payload: BillingTransactionalPayload;
}

/** Whether a Transactional email still goes, or its Bill or charge moved on. */
export type TransactionalFate = 'send' | 'settled' | 'old-link';

export interface ReplaceTransactionalInput extends TransactionalFateInput {
  tx: TransactionContext;
}

export interface WrapHandlerInput {
  handler: NotificationKindHandler<ChurchRecipient>;
}

export interface TransactionalEmailOfInput {
  payload: BillingTransactionalPayload;
  churchName: string;
}

export interface RetentionWarningKindInput {
  warning: RetentionWarning;
}

export interface LockOnNowInput {
  churchId: ChurchId;
  billId: string;
  /** The day the notice was queued with; null when it names none. */
  lockOn: CalendarDay | null;
}

export interface RecipientInput {
  to: ChurchRecipient;
}

export interface ChurchPageUrlInput {
  churchId: ChurchId;
}

export interface ChurchNameOfInput {
  churchId: ChurchId;
}

/** A Transactional email's payload, by the money event it tells of. */
export type TransactionalEmail = Extract<
  BillingEmailPayload,
  {
    kind:
      | 'billing.bill-issued'
      | 'billing.payment-confirmed'
      | 'billing.payment-attempt-failed'
      | 'billing.bill-overdue';
  }
>;
