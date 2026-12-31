import type { EmailLocale } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type {
  AvailabilityEmail,
  CycleReadyToPrepareEmail,
  EventCancelledEmail,
  EventChangedEmail,
  SchedulePublishedEmail,
  ScheduleUpdatedEmail,
  SwapRequestAnsweredEmail,
  SwapRequestCoveredEmail,
  SwapRequestEmail,
  SwapRequestPlacedEmail,
} from '@/modules/scheduling/domain/contracts/infrastructure/scheduling-email-sender';

export type MemberNotificationEmail =
  | AvailabilityEmail
  | SchedulePublishedEmail
  | ScheduleUpdatedEmail
  | SwapRequestEmail;

export interface MemberNotificationContentInput {
  payload: MemberNotificationEmail;
  locale: EmailLocale;
}

export interface AvailabilityFactLinesInput {
  payload: AvailabilityEmail;
  locale: EmailLocale;
}

export interface CycleReadyToPrepareContentInput {
  payload: CycleReadyToPrepareEmail;
  locale: EmailLocale;
}

export interface EventChangedContentInput {
  payload: EventChangedEmail;
  locale: EmailLocale;
}

export type EventMoveImpact = Extract<
  EventChangedEmail['change'],
  { kind: 'move' }
>['impacts'][number];

export interface EventMoveImpactLineInput {
  impact: EventMoveImpact;
  locale: EmailLocale;
}

export interface EventCancelledTitleInput {
  eventTitle: string;
  hidden?: boolean;
  eventTimeBlockId?: string;
  start: EventCancelledEmail['start'];
  churchTimezone: string;
  locale: EmailLocale;
}

export interface EventCancelledContentInput {
  payload: EventCancelledEmail;
  locale: EmailLocale;
}

export interface SwapRequestAnsweredContentInput {
  payload: SwapRequestAnsweredEmail;
  locale: EmailLocale;
}

export interface SwapRequestCoveredContentInput {
  payload: SwapRequestCoveredEmail;
  locale: EmailLocale;
}

export interface SwapRequestPlacedContentInput {
  payload: SwapRequestPlacedEmail;
  locale: EmailLocale;
}
