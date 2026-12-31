import type {
  AvailabilityDeliveryFacts,
  CycleReadyToPrepareDeliveryFacts,
  SchedulingNotificationRequestDataOf,
} from '../../scheduling-notification-kinds';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { Notification } from '@/modules/core/domain/entities/notification';
import type { ResolvedDeliveryFacts } from '@/modules/core/domain/notification-kinds';
import type { AvailabilityCheckRepository } from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { SwapRequestRepository } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';
import type { SchedulingPermissionQuestion } from '@/modules/scheduling/domain/permissions/scheduling-access';

export interface SchedulingNotificationFactsDependencies {
  authorityManager: Pick<
    IAuthorityManager<SchedulingPermissionQuestion>,
    'resolveAccess'
  >;
  churchRepository: ChurchRepository;
  ministryRepository: MinistryRepository;
  cycleRepository: CycleRepository;
  eventRepository: PlanningEventRepository;
  availabilityCheckRepository: AvailabilityCheckRepository;
  participationRepository: MinistryParticipationRepository;
  swapRequestRepository: SwapRequestRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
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

export interface InboxNoticesInput {
  churchId: ChurchRecipient['churchId'];
  /** A loaded inbox page's notices. */
  notices: Notification[];
}

/** A loaded inbox page's notices, asked about for the person reading it. */
export interface ReaderInboxNoticesInput extends InboxNoticesInput {
  userId: ChurchRecipient['userId'];
}

/** Which Schedule a read row is about. */
export interface ScheduleRowKey {
  ministryId: string;
  cycleId: string;
}

export interface ISchedulingNotificationFacts {
  /** The notices as they read now: without the titles of a now-hidden Event or block. */
  wordedForHiddenChoice(input: InboxNoticesInput): Promise<Notification[]>;
  /** Per notice of an ask or its reminder: whether its reader may still answer, and has a Shift to answer in it. */
  availabilityUnanswered(input: ReaderInboxNoticesInput): Promise<boolean[]>;
  /** Per notice: whether one of its Ministries' Schedules is still to prepare, by its reader, in a Cycle that is not Past. */
  cycleUnprepared(input: ReaderInboxNoticesInput): Promise<boolean[]>;
  /** Per notice: whether the request is open, its Shift not started, and its reader may still settle it. */
  swapRequestOpen(input: ReaderInboxNoticesInput): Promise<boolean[]>;
  availability(
    input: ResolveAvailabilityInput,
  ): Promise<ResolvedDeliveryFacts<AvailabilityDeliveryFacts> | null>;
  cycleReadyToPrepare(
    input: ResolveCycleReadyToPrepareInput,
  ): Promise<ResolvedDeliveryFacts<CycleReadyToPrepareDeliveryFacts> | null>;
}
