import type {
  AvailabilityDeliveryFacts,
  CycleReadyToPrepareDeliveryFacts,
  SchedulingNotificationRequestDataOf,
} from '../../scheduling-notification-kinds';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { Notification } from '@/modules/core/domain/entities/notification';
import type { ResolvedDeliveryFacts } from '@/modules/core/domain/notification-kinds';
import type { AvailabilityCheckRepository } from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';

export interface SchedulingNotificationFactsDependencies {
  churchRepository: ChurchRepository;
  ministryRepository: MinistryRepository;
  cycleRepository: CycleRepository;
  eventRepository: PlanningEventRepository;
  availabilityCheckRepository: AvailabilityCheckRepository;
  /** Base URL of the web app, for deep links. */
  webBaseUrl: string;
}

export interface ResolveAvailabilityInput {
  churchId: ChurchRecipient['churchId'];
  userId: ChurchRecipient['userId'];
  data: SchedulingNotificationRequestDataOf<'availability_opened'>;
}

export interface ResolveCycleReadyToPrepareInput {
  churchId: ChurchRecipient['churchId'];
  data: SchedulingNotificationRequestDataOf<'cycle_ready_to_prepare'>;
}

export interface WordedForHiddenChoiceInput {
  churchId: ChurchRecipient['churchId'];
  /** A loaded inbox page's notices. */
  notices: Notification[];
}

export interface ISchedulingNotificationFacts {
  /** The notices as they read now: without the titles of a now-hidden Event or block. */
  wordedForHiddenChoice(
    input: WordedForHiddenChoiceInput,
  ): Promise<Notification[]>;
  availability(
    input: ResolveAvailabilityInput,
  ): Promise<ResolvedDeliveryFacts<AvailabilityDeliveryFacts> | null>;
  cycleReadyToPrepare(
    input: ResolveCycleReadyToPrepareInput,
  ): Promise<ResolvedDeliveryFacts<CycleReadyToPrepareDeliveryFacts> | null>;
}
