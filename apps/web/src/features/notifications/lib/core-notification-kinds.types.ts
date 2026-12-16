import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

/** The kinds Core supplies words and links for. */
export type CoreNotificationKind =
  | 'ministry_invitation'
  | 'ministry_added'
  | 'ministry_removed'
  | 'ministry_leader_level_changed';

export type MinistryAddedItem = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ministry_added' }
>;

export type MinistryAddedData = MinistryAddedItem['data'];

export type MinistryInvitationData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ministry_invitation' }
>['data'];
