import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { NotificationKindHandler } from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { RetentionWarning } from '@/modules/core/domain/entities/church-module';

/** Billing's kinds, filed under Faturamento; each runs whatever a Module's state. */
export interface IBillingNotificationKinds {
  notificationKinds(): NotificationKindHandler<ChurchRecipient>[];
}

export interface BillingNotificationKindsDependencies {
  /** The Church's name, read at delivery. */
  churchRepository: ChurchRepository;
  /** Whose stored bell counts a retention warning: the Owner's. */
  billingAudienceRepository: Pick<BillingAudienceRepository, 'listOwners'>;
  /** Core's mark that a retention warning counted (spec #1555). */
  retentionMarks: Pick<ChurchModuleRepository, 'saveRetentionWarningCounted'>;
}

export interface RetentionWarningKindInput {
  warning: RetentionWarning;
}

export interface ChurchNameOfInput {
  churchId: ChurchId;
}
