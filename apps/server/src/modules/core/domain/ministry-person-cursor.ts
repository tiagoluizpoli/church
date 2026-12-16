import {
  decodeListCursor,
  encodeListCursor,
} from '@/shared/domain/list-cursor';

/** The two name-ordered lists of a Ministry's people; a cursor of one never pages the other. */
export type MinistryPersonList = 'members' | 'candidates';

export interface MinistryPersonCursorPosition {
  name: string;
  id: string;
}

export interface EncodeMinistryPersonCursorInput
  extends MinistryPersonCursorPosition {
  scope: MinistryPersonList;
}

/** Opaque, URL-safe `(name, member id)` position in one Ministry's members or add candidates. */
export function encodeMinistryPersonCursor({
  scope,
  name,
  id,
}: EncodeMinistryPersonCursorInput): string {
  return encodeListCursor({ owner: `ministry-${scope}`, fields: [name, id] });
}

export interface DecodeMinistryPersonCursorInput {
  scope: MinistryPersonList;
  cursor: string;
}

/** Returns undefined for anything `encodeMinistryPersonCursor` could not have produced for `scope`. */
export function decodeMinistryPersonCursor({
  scope,
  cursor,
}: DecodeMinistryPersonCursorInput): MinistryPersonCursorPosition | undefined {
  const fields = decodeListCursor({
    owner: `ministry-${scope}`,
    cursor,
    size: 2,
  });
  const [name, id] = fields ?? [];
  return name !== undefined && id ? { name, id } : undefined;
}
