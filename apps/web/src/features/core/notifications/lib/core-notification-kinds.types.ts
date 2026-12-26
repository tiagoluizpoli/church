import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

/** The kinds Core supplies words and links for. */
export type CoreNotificationKind =
  | 'ministry_invitation'
  | 'ministry_added'
  | 'ministry_removed'
  | 'ministry_leader_level_changed'
  | 'ownership_transfer_started'
  | 'ownership_transfer_completed'
  | 'ownership_transfer_cancelled';

export type MinistryAddedItem = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ministry_added' }
>;

export type MinistryAddedData = MinistryAddedItem['data'];

export type MinistryInvitationData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ministry_invitation' }
>['data'];

/** What every Ownership Transfer notice carries, whichever moment it tells. */
export type OwnershipTransferData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ownership_transfer_started' }
>['data'];

export type OwnershipTransferCancelledData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ownership_transfer_cancelled' }
>['data'];
