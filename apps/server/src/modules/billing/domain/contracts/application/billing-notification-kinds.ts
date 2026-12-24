import type { AppConfig } from '@church/app-config';
import type { BillingTransactionalPayload } from '../../billing-transactional-email';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { BillingEmailPayload } from '@/modules/billing/domain/contracts/infrastructure/billing-email-sender';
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
import type { OutboxMessage } from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import type { RetentionWarning } from '@/modules/core/domain/entities/church-module';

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
  /** Core's mark that a retention warning counted (spec #1555). */
  retentionMarks: Pick<ChurchModuleRepository, 'saveRetentionWarningCounted'>;
  /** Renders a Transactional email before its first attempt. */
  emailPreparer: EmailPreparer;
  /** The Church's language, until a Church or person has its own. */
  defaultLocale: AppConfig['defaultLocale'];
  /** The web app's address: the money emails' button opens Faturamento. */
  webBaseUrl: string;
  /** Asks, at each delivery, who may still see the Church's bills. */
  authorityManager: Pick<
    IAuthorityManager<BillingPermissionQuestion>,
    'decidePermission'
  >;
}

export interface ToWhoSeesBillsInput {
  handler: NotificationKindHandler<ChurchRecipient>;
}

export interface TransactionalEmailOfInput {
  payload: BillingTransactionalPayload;
  churchName: string;
}

export interface RetentionWarningKindInput {
  warning: RetentionWarning;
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
