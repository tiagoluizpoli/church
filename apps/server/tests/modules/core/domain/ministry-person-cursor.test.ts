import { describe, expect, it } from 'vitest';
import {
  decodeMinistryPersonCursor,
  encodeMinistryPersonCursor,
} from '@/modules/core/domain/ministry-person-cursor';
import { encodePeopleListCursor } from '@/modules/core/domain/people-list-cursor';

describe.each([
  ['members', 'candidates'],
  ['candidates', 'members'],
] as const)('ministry %s cursor', (scope, other) => {
  it('round-trips the name and member id, an empty name included', () => {
    const cursor = encodeMinistryPersonCursor({
      scope,
      name: 'Sam Same',
      id: 'm-sama',
    });
    expect(cursor).toMatch(/^[\w-]+$/);
    expect(decodeMinistryPersonCursor({ scope, cursor })).toEqual({
      name: 'Sam Same',
      id: 'm-sama',
    });
    expect(
      decodeMinistryPersonCursor({
        scope,
        cursor: encodeMinistryPersonCursor({ scope, name: '', id: 'm-1' }),
      }),
    ).toEqual({ name: '', id: 'm-1' });
  });

  it("refuses garbage, an empty id, the other list's and the people list's cursor", () => {
    expect(
      decodeMinistryPersonCursor({ scope, cursor: 'nope!' }),
    ).toBeUndefined();
    expect(
      decodeMinistryPersonCursor({
        scope,
        cursor: encodeMinistryPersonCursor({ scope, name: 'A', id: '' }),
      }),
    ).toBeUndefined();
    expect(
      decodeMinistryPersonCursor({
        scope,
        cursor: encodeMinistryPersonCursor({
          scope: other,
          name: 'A',
          id: 'm-1',
        }),
      }),
    ).toBeUndefined();
    expect(
      decodeMinistryPersonCursor({
        scope,
        cursor: encodePeopleListCursor({ name: 'A', id: 'm-1' }),
      }),
    ).toBeUndefined();
  });
});
