import { describe, expect, it } from 'vitest';
import {
  decodeMinistryPersonCursor,
  encodeMinistryPersonCursor,
} from '@/domain/ministry-person-cursor';
import { encodePeopleListCursor } from '@/domain/people-list-cursor';

describe.each([
  ['members', 'candidates'],
  ['candidates', 'members'],
] as const)('ministry %s cursor', (list, other) => {
  it('round-trips the name and member id, an empty name included', () => {
    const cursor = encodeMinistryPersonCursor({
      list,
      name: 'Sam Same',
      id: 'm-sama',
    });
    expect(cursor).toMatch(/^[\w-]+$/);
    expect(decodeMinistryPersonCursor({ list, cursor })).toEqual({
      name: 'Sam Same',
      id: 'm-sama',
    });
    expect(
      decodeMinistryPersonCursor({
        list,
        cursor: encodeMinistryPersonCursor({ list, name: '', id: 'm-1' }),
      }),
    ).toEqual({ name: '', id: 'm-1' });
  });

  it("refuses garbage, an empty id, the other list's and the people list's cursor", () => {
    expect(
      decodeMinistryPersonCursor({ list, cursor: 'nope!' }),
    ).toBeUndefined();
    expect(
      decodeMinistryPersonCursor({
        list,
        cursor: encodeMinistryPersonCursor({ list, name: 'A', id: '' }),
      }),
    ).toBeUndefined();
    expect(
      decodeMinistryPersonCursor({
        list,
        cursor: encodeMinistryPersonCursor({
          list: other,
          name: 'A',
          id: 'm-1',
        }),
      }),
    ).toBeUndefined();
    expect(
      decodeMinistryPersonCursor({
        list,
        cursor: encodePeopleListCursor({ name: 'A', id: 'm-1' }),
      }),
    ).toBeUndefined();
  });
});
