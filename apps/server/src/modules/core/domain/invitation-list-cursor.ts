import {
  INVITATION_LIST_KIND_OPTIONS,
  type InvitationListKind,
} from './entities/invitation-list-item';
import {
  decodeListCursor,
  encodeListCursor,
} from '@/shared/domain/list-cursor';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Church Invitation ids are Better Auth strings, not UUIDs.
const SAFE_ID = /^[\w-]{1,128}$/;
const GROUPS = ['0', '1', '2'];
const SORT_KEY = /^-?\d{1,19}$/;

/**
 * A row's place in the list order: its group (0 open, 1 closed with a stamp, 2 closed without),
 * its sort instant in microseconds (negated for closed rows, so newest closed sorts first; 0 when
 * unstamped), then kind and id.
 */
export interface InvitationListCursorPosition {
  group: number;
  sortKey: string;
  kind: InvitationListKind;
  id: string;
}

/** Opaque, URL-safe `(group, sortKey, kind, id)` position. */
export function encodeInvitationListCursor({
  group,
  sortKey,
  kind,
  id,
}: InvitationListCursorPosition): string {
  return encodeListCursor({
    owner: 'invitations',
    fields: [String(group), sortKey, kind, id],
  });
}

export interface DecodeInvitationListCursorInput {
  cursor: string;
}

/** Returns undefined for anything `encodeInvitationListCursor` could not have produced. */
export function decodeInvitationListCursor({
  cursor,
}: DecodeInvitationListCursorInput): InvitationListCursorPosition | undefined {
  const [group, sortKey, kind, id] =
    decodeListCursor({ owner: 'invitations', cursor, size: 4 }) ?? [];
  if (!group || !sortKey || !kind || !id) return undefined;
  if (!GROUPS.includes(group) || !SORT_KEY.test(sortKey)) return undefined;
  if (!INVITATION_LIST_KIND_OPTIONS.includes(kind as InvitationListKind)) {
    return undefined;
  }
  if (!(kind === 'ministry' ? UUID.test(id) : SAFE_ID.test(id))) {
    return undefined;
  }
  return {
    group: Number(group),
    sortKey,
    kind: kind as InvitationListKind,
    id,
  };
}
