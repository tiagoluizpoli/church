import type { CalendarDay, Instant } from '@lunalabs/time';
import type { SchedulingNotificationDataOf } from '../../scheduling-notification-kinds';

/** Scheduling's email payloads: the facts its kind handlers freeze for each kind. */

/** Availability opened (initial Ask) and its reminder: same facts, own words. */
export interface AvailabilityEmail {
  kind: 'availability.opened' | 'availability.reminder';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  cycleName: string;
  cycleStartDate: CalendarDay;
  cycleEndDate: CalendarDay;
  actionUrl: string;
  /** Absent once the recipient left the Ministry. */
  shiftCount?: number;
  /** Absent when the ask has no Deadline. */
  answerBy?: CalendarDay;
  deadlinePassed?: boolean;
}

export interface SchedulePublishedEmailShift {
  eventTitle: string;
  roleName: string;
  sectorName: string;
  startsAt: Instant;
  endsAt: Instant;
}

export interface SchedulePublishedEmail {
  kind: 'schedule.published';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  cycleName: string;
  /** The Church Timezone the Instants are read in. */
  churchTimezone: string;
  shifts: SchedulePublishedEmailShift[];
  actionUrl: string;
}

export type ScheduleUpdatedEmailChange =
  | {
      kind: 'added' | 'removed';
      assignment: SchedulePublishedEmailShift;
    }
  | {
      kind: 'moved';
      before: SchedulePublishedEmailShift;
      after: SchedulePublishedEmailShift;
    };

export interface ScheduleUpdatedEmail
  extends Omit<SchedulePublishedEmail, 'kind' | 'shifts'> {
  kind: 'schedule.updated';
  changes: ScheduleUpdatedEmailChange[];
}

/** N2: an open Cycle the recipient's Ministries now prepare. */
export interface CycleReadyToPrepareEmail {
  kind: 'cycle.ready-to-prepare';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  cycleName: string;
  cycleStartDate: CalendarDay;
  cycleEndDate: CalendarDay;
  eventCount: number;
  ministryNames: string[];
  actionUrl: string;
}

/** N10: an admin changed an Event of an Open Cycle. */
export interface EventChangedEmail {
  kind: 'event.changed';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  cycleName: string;
  eventTitle: string;
  adminName: string;
  churchTimezone: string;
  ministryNames: string[];
  change: SchedulingNotificationDataOf<'event_changed'>['change'];
  /** Queued while hidden: the title is never written. */
  hidden?: boolean;
  eventTimeBlockId?: string;
  actionUrl: string;
}

/** N9: an admin cancelled the recipient's published Shifts. */
export interface EventCancelledEmail {
  kind: 'event.cancelled';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  eventTitle: string;
  /** The cancelled scope's start; its day names the message. */
  start: Instant;
  churchTimezone: string;
  shifts: SchedulingNotificationDataOf<'event_cancelled'>['shifts'];
  /** Queued while hidden: the title is never written. */
  hidden?: boolean;
  eventTimeBlockId?: string;
  actionUrl: string;
}

/** N7: a Volunteer raised a Swap request; the note is leader-facing. */
export interface SwapRequestEmail {
  kind: 'swap.request';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  churchTimezone: string;
  volunteerName: string;
  shift: SchedulePublishedEmailShift;
  note?: string;
  actionUrl: string;
}

/** N8: the leader kept the Volunteer on an Assignment and answered. */
export interface SwapRequestAnsweredEmail {
  kind: 'swap-request.answered';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  leaderName: string;
  churchTimezone: string;
  shift: SchedulePublishedEmailShift;
  reply?: string;
  actionUrl: string;
}

/** A leader covered the recipient's Swap request and took them off the Shift. */
export interface SwapRequestCoveredEmail {
  kind: 'swap-request.covered';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  leaderName: string;
  churchTimezone: string;
  shift: SchedulePublishedEmailShift;
  message?: string;
  /** My schedule. */
  actionUrl: string;
}

/** A cover placed the recipient on a Shift; never names who they replace. */
export interface SwapRequestPlacedEmail {
  kind: 'swap-request.placed';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  churchTimezone: string;
  shift: SchedulePublishedEmailShift;
  message?: string;
  /** The new Assignment's page. */
  actionUrl: string;
}

export type SchedulingEmailPayload =
  | EventCancelledEmail
  | EventChangedEmail
  | SwapRequestAnsweredEmail
  | SwapRequestCoveredEmail
  | SwapRequestPlacedEmail
  | SwapRequestEmail
  | AvailabilityEmail
  | CycleReadyToPrepareEmail
  | SchedulePublishedEmail
  | ScheduleUpdatedEmail;
