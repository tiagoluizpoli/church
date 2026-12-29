import type {
  AvailabilityDeliveryFacts,
  SchedulingNotificationRequestDataOf,
} from '../../scheduling-notification-kinds';
import type { ISchedulingNotificationFacts } from './scheduling-notification-facts';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { NotificationKindHandler } from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

/** Scheduling's 11 kinds: availability, Cycles, Schedules, Events and Swap requests. */
export interface ISchedulingNotificationKinds {
  notificationKinds(): NotificationKindHandler<ChurchRecipient>[];
}

export interface SchedulingNotificationKindsDependencies {
  /** Is the Module on in the Church a message belongs to? */
  churchModuleRepository: ChurchModuleRepository;
  schedulingFacts: ISchedulingNotificationFacts;
  /** Base URL of the web app, for deep links in emails. */
  webBaseUrl: string;
}

export interface SchedulingActionUrlInput {
  /** Starts with `/`; may carry a query. */
  path: string;
  churchId: ChurchRecipient['churchId'];
}

export interface EventChangedPathInput {
  data: SchedulingNotificationRequestDataOf<'event_changed'>;
}

/** The availability kinds share their facts, emails and inbox data. */
export type AvailabilityKind = 'availability_opened' | 'availability_reminder';

export interface AvailabilityKindInput {
  kind: AvailabilityKind;
  emailKind: 'availability.opened' | 'availability.reminder';
}

export interface AvailabilityEmailFactsInput {
  data: AvailabilityDeliveryFacts;
}
