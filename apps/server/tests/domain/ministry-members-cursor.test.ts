import { describe, expect, it } from 'vitest';
import {
  decodeMinistryMembersCursor,
  encodeMinistryMembersCursor,
} from '@/domain/ministry-members-cursor';
import { encodePeopleListCursor } from '@/domain/people-list-cursor';

describe('ministry members cursor', () => {
  it('round-trips the name and member id', () => {
    const cursor = encodeMinistryMembersCursor({
      name: 'Sam Same',
      id: 'm-sama',
    });
    expect(cursor).toMatch(/^[\w-]+$/);
    expect(decodeMinistryMembersCursor({ cursor })).toEqual({
      name: 'Sam Same',
      id: 'm-sama',
    });
  });

  it('keeps an empty name', () => {
    const cursor = encodeMinistryMembersCursor({ name: '', id: 'm-1' });
    expect(decodeMinistryMembersCursor({ cursor })).toEqual({
      name: '',
      id: 'm-1',
    });
  });

  it("refuses garbage, an empty id and the people list's cursor", () => {
    expect(decodeMinistryMembersCursor({ cursor: 'nope!' })).toBeUndefined();
    expect(
      decodeMinistryMembersCursor({
        cursor: encodeMinistryMembersCursor({ name: 'A', id: '' }),
      }),
    ).toBeUndefined();
    expect(
      decodeMinistryMembersCursor({
        cursor: encodePeopleListCursor({ name: 'A', id: 'm-1' }),
      }),
    ).toBeUndefined();
  });
});
