import type {
  InvitationStatus,
  InvitationStatusParamInput,
} from '@/features/core/invitations/invitation-status.types';

/** Every status word, in the order the filter lists them. */
export const INVITATION_STATUSES: InvitationStatus[] = [
  'pending',
  'expired',
  'closed',
];

/** The server's default when the request names no status. */
export const DEFAULT_INVITATION_STATUSES: InvitationStatus[] = [
  'pending',
  'expired',
];

/** The statuses a comma-separated value names; undefined when absent or when any word is unknown. */
export function parseInvitationStatuses({
  param,
}: InvitationStatusParamInput): InvitationStatus[] | undefined {
  if (!param) return undefined;
  const words = param.split(',');
  if (!words.every((word) => (INVITATION_STATUSES as string[]).includes(word)))
    return undefined;
  return INVITATION_STATUSES.filter((status) => words.includes(status));
}

/** The canonical comma-separated value; undefined for the default, which stays off the URL and the request. */
export function invitationStatusParam({
  param,
}: InvitationStatusParamInput): string | undefined {
  const statuses = parseInvitationStatuses({ param });
  if (!statuses) return undefined;
  const value = statuses.join(',');
  return value === DEFAULT_INVITATION_STATUSES.join(',') ? undefined : value;
}
