import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { NotificationKindHandler } from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

/** Billing's kinds, filed under Faturamento; each runs whatever a Module's state. */
export interface IBillingNotificationKinds {
  notificationKinds(): NotificationKindHandler<ChurchRecipient>[];
}

export interface BillingNotificationKindsDependencies {
  /** The Church's name, read at delivery. */
  churchRepository: ChurchRepository;
}

export interface ChurchNameOfInput {
  churchId: ChurchId;
}
