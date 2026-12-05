import { decodeListCursor, encodeListCursor } from './list-cursor';

export interface MinistryCandidatesCursorPosition {
  name: string;
  id: string;
}

/** Opaque, URL-safe `(name, member id)` position in one Ministry's add candidates. */
export function encodeMinistryCandidatesCursor({
  name,
  id,
}: MinistryCandidatesCursorPosition): string {
  return encodeListCursor({ owner: 'ministry-candidates', fields: [name, id] });
}

export interface DecodeMinistryCandidatesCursorInput {
  cursor: string;
}

/** Returns undefined for anything `encodeMinistryCandidatesCursor` could not have produced. */
export function decodeMinistryCandidatesCursor({
  cursor,
}: DecodeMinistryCandidatesCursorInput):
  | MinistryCandidatesCursorPosition
  | undefined {
  const fields = decodeListCursor({
    owner: 'ministry-candidates',
    cursor,
    size: 2,
  });
  const [name, id] = fields ?? [];
  return name !== undefined && id ? { name, id } : undefined;
}
