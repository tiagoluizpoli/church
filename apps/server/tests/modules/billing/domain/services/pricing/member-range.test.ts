import { describe, expect, it } from 'vitest';
import { memberRangeOf } from '@/modules/billing/domain/services/pricing/member-range';

describe('the Member Range of a count', () => {
  it.each([
    [0, { position: 1, from: 0, upTo: 150 }],
    [150, { position: 1, from: 0, upTo: 150 }],
    [151, { position: 2, from: 151, upTo: 500 }],
    [500, { position: 2, from: 151, upTo: 500 }],
    [501, { position: 3, from: 501, upTo: 1000 }],
    [1000, { position: 3, from: 501, upTo: 1000 }],
    [1001, { position: 4, from: 1001, upTo: 2000 }],
    [2000, { position: 4, from: 1001, upTo: 2000 }],
    [2001, { position: 5, from: 2001, upTo: 5000 }],
    [5000, { position: 5, from: 2001, upTo: 5000 }],
    [5001, { position: 6, from: 5001, upTo: null }],
    [80_000, { position: 6, from: 5001, upTo: null }],
  ])('%i members are in %o', (count, range) => {
    expect(memberRangeOf({ count })).toEqual(range);
  });
});
