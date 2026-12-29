import type {
  GetNotifications200ItemsItem,
  GetNotificationsCategory,
} from '@/infrastructure/api/churchAPI.schemas';
import type { ChipLook } from '@/shared/components/kind-chip.types';
import type { CallerAccess } from '@/shared/hooks/caller-access.types';

type NotificationKindName = GetNotifications200ItemsItem['kind'];

/** Which of the three coloured labels a detail line carries, if any. */
export type NotificationDetailLabel = 'added' | 'removed' | 'changed';

export interface NotificationDetailLine {
  /** Which coloured label the line carries: what happened to it. */
  change?: NotificationDetailLabel;
  text: string;
}

export interface NotificationWords {
  title: string;
  /** One line under the title; the bell and Home clamp it to two. */
  summary: string;
  /** The full text, one line per Shift or change. */
  details: NotificationDetailLine[];
  /** A reason or message someone wrote, as its own line. */
  message?: string;
  /** Set only for a kind this build does not know. */
  unknownKind?: true;
}

export type NotificationNavigationTarget =
  | { to: '/app/notifications' }
  | { to: '/app' }
  | { to: '/app/billing' }
  | { to: '/app/modules' }
  | { to: '/app/ministries/$ministryId'; params: { ministryId: string } }
  | { to: '/app/my-schedule' }
  | { to: '/app/my-schedule/$assignmentId'; params: { assignmentId: string } }
  | {
      to: '/app/my-schedule/$ministryId/$cycleId';
      params: { ministryId: string; cycleId: string };
    }
  | { to: '/app/people/$memberId/access'; params: { memberId: string } }
  | { to: '/app/availability' }
  | { to: '/app/availability/$checkId'; params: { checkId: string } }
  | {
      to: '/app/invitations/ministry/$invitationId';
      params: { invitationId: string };
    }
  | {
      to: '/app/schedules/$ministryId/$cycleId';
      params: { ministryId: string; cycleId: string };
    }
  | {
      to: '/app/schedules/$ministryId/$cycleId/assign';
      params: { ministryId: string; cycleId: string };
      search: { swapRequest: string };
    }
  | {
      to: '/app/schedules';
      search: { cycleId: string; ministryIds: string };
    };

/** One line of a Notification that opens a place of its own. */
export interface NotificationLink {
  label: string;
  target: NotificationNavigationTarget;
}

/** The Notification asked about, with who reads it. */
export type NotificationDestinationQuestion<
  Item extends GetNotifications200ItemsItem,
> = Item & { access: CallerAccess };

/**
 * What a Module supplies for one of its kinds. Methods, so a Module's entry
 * reads its own kind's data exactly and the catalog still holds them all.
 */
export interface NotificationKind<Item extends GetNotifications200ItemsItem> {
  /** Rendered at read time from the frozen data, so a locale change follows. */
  words(item: Item): NotificationWords;
  /** The fixed verb for a kind that needs the person, shown while its request is open; never says it is done. */
  action?(): string;
  /**
   * Where opening it goes; the destination checks access itself. `null` opens
   * nothing: a place the reader can't open would only refuse them. `access` is
   * the reader's, for a kind that also reaches people who can't open its place.
   */
  destination(
    input: NotificationDestinationQuestion<Item>,
  ): NotificationNavigationTarget | null;
  /** The lines that each open a place of their own. */
  links?(item: Item): NotificationLink[];
}

/** A Module's kinds, each read with its own data. */
export type NotificationKinds<Kind extends NotificationKindName> = {
  [Name in Kind]: NotificationKind<
    Extract<GetNotifications200ItemsItem, { kind: Name }>
  >;
};

/** Who the Tipo filter is asked about: the caller, in their Active Church. */
export interface NotificationCategoryOfferInput {
  access: CallerAccess;
  churchId: string;
}

/** A category's chip and its name in the Tipo filter. */
export interface NotificationCategoryDisplay extends ChipLook {
  label(): string;
  /** Whether the Tipo filter offers it to the caller; absent, to everyone. */
  offeredTo?(input: NotificationCategoryOfferInput): boolean;
}

/**
 * Every Module's notice words and links, which the `/app` route hands down.
 * Both lists cover the generated API types: a kind or category left out fails
 * typecheck.
 */
export interface NotificationCatalog {
  kinds: NotificationKinds<NotificationKindName>;
  /** In the order the Tipo filter offers them. */
  categories: Record<GetNotificationsCategory, NotificationCategoryDisplay>;
}
