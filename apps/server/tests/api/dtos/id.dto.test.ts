import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { idSchema } from '@/api/dtos/id.dto';

const V4_ID = '4b3e2a1c-7d6f-4e5a-9b8c-0d1e2f3a4b5c';
const NIL_ID = '00000000-0000-0000-0000-000000000000';

describe('idSchema', () => {
  it.each([
    ['a v4 id', V4_ID],
    ['an upper-case v4 id', V4_ID.toUpperCase()],
    ['a generated id', randomUUID()],
    ['the nil UUID', NIL_ID],
  ])('accepts %s', (_label, id) => {
    expect(idSchema.safeParse(id)).toEqual({ success: true, data: id });
  });

  it.each([
    ['a non-hex string', 'not-a-uuid'],
    ['an id without dashes', '4b3e2a1c7d6f4e5a9b8c0d1e2f3a4b5c'],
    ['a truncated id', '4b3e2a1c-7d6f-4e5a-9b8c-0d1e2f3a4b5'],
    ['an empty string', ''],
    ['an id with version digit 0', '4b3e2a1c-7d6f-0e5a-9b8c-0d1e2f3a4b5c'],
    ['an id with version digit 9', '4b3e2a1c-7d6f-9e5a-9b8c-0d1e2f3a4b5c'],
    ['an id with variant digit 7', '4b3e2a1c-7d6f-4e5a-7b8c-0d1e2f3a4b5c'],
    ['an id with variant digit c', '4b3e2a1c-7d6f-4e5a-cb8c-0d1e2f3a4b5c'],
    ['an all-ones legacy fixture id', '11111111-1111-1111-1111-111111111111'],
  ])('refuses %s', (_label, id) => {
    expect(idSchema.safeParse(id).success).toBe(false);
  });
});
