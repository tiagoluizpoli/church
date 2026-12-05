import { decodeListCursor, encodeListCursor } from './list-cursor';

export interface MinistryMembersCursorPosition {
  name: string;
  id: string;
}

/** Opaque, URL-safe `(name, member id)` position in one Ministry's members list. */
export function encodeMinistryMembersCursor({
  name,
  id,
}: MinistryMembersCursorPosition): string {
  return encodeListCursor({ owner: 'ministry-members', fields: [name, id] });
}

export interface DecodeMinistryMembersCursorInput {
  cursor: string;
}

/** Returns undefined for anything `encodeMinistryMembersCursor` could not have produced. */
export function decodeMinistryMembersCursor({
  cursor,
}: DecodeMinistryMembersCursorInput):
  | MinistryMembersCursorPosition
  | undefined {
  const fields = decodeListCursor({
    owner: 'ministry-members',
    cursor,
    size: 2,
  });
  const [name, id] = fields ?? [];
  return name !== undefined && id ? { name, id } : undefined;
}
