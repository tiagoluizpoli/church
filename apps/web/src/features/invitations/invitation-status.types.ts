import type { ListInvitations200ItemsItemDisplayStatus } from '@/infrastructure/api/churchAPI.schemas';

export type InvitationStatus = ListInvitations200ItemsItemDisplayStatus;

export interface InvitationStatusParamInput {
  /** The comma-separated `status` value of the URL or the request. */
  param: string | undefined;
}
