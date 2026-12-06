import { decodeListCursor, encodeListCursor } from './list-cursor';

/** The two name-ordered lists of a Ministry's people; a cursor of one never pages the other. */
export type MinistryPersonList = 'members' | 'candidates';

export interface MinistryPersonCursorPosition {
  name: string;
  id: string;
}

export interface EncodeMinistryPersonCursorInput
  extends MinistryPersonCursorPosition {
  list: MinistryPersonList;
}

/** Opaque, URL-safe `(name, member id)` position in one Ministry's members or add candidates. */
export function encodeMinistryPersonCursor({
  list,
  name,
  id,
}: EncodeMinistryPersonCursorInput): string {
  return encodeListCursor({ owner: `ministry-${list}`, fields: [name, id] });
}

export interface DecodeMinistryPersonCursorInput {
  list: MinistryPersonList;
  cursor: string;
}

/** Returns undefined for anything `encodeMinistryPersonCursor` could not have produced for `list`. */
export function decodeMinistryPersonCursor({
  list,
  cursor,
}: DecodeMinistryPersonCursorInput): MinistryPersonCursorPosition | undefined {
  const fields = decodeListCursor({
    owner: `ministry-${list}`,
    cursor,
    size: 2,
  });
  const [name, id] = fields ?? [];
  return name !== undefined && id ? { name, id } : undefined;
}
