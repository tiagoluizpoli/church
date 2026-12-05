import { describe, expect, it } from 'vitest';
import {
  decodeMinistryCandidatesCursor,
  encodeMinistryCandidatesCursor,
} from '@/domain/ministry-candidates-cursor';
import { encodeMinistryMembersCursor } from '@/domain/ministry-members-cursor';

describe('ministry candidates cursor', () => {
  it('round-trips the name and member id, an empty name included', () => {
    const cursor = encodeMinistryCandidatesCursor({
      name: 'Sam Same',
      id: 'm-sama',
    });
    expect(cursor).toMatch(/^[\w-]+$/);
    expect(decodeMinistryCandidatesCursor({ cursor })).toEqual({
      name: 'Sam Same',
      id: 'm-sama',
    });
    expect(
      decodeMinistryCandidatesCursor({
        cursor: encodeMinistryCandidatesCursor({ name: '', id: 'm-1' }),
      }),
    ).toEqual({ name: '', id: 'm-1' });
  });

  it("refuses garbage, an empty id and the members list's cursor", () => {
    expect(decodeMinistryCandidatesCursor({ cursor: 'nope!' })).toBeUndefined();
    expect(
      decodeMinistryCandidatesCursor({
        cursor: encodeMinistryCandidatesCursor({ name: 'A', id: '' }),
      }),
    ).toBeUndefined();
    expect(
      decodeMinistryCandidatesCursor({
        cursor: encodeMinistryMembersCursor({ name: 'A', id: 'm-1' }),
      }),
    ).toBeUndefined();
  });
});
