import { describe, expect, it } from 'vitest';
import { parseGracePeriod } from '@/modules/billing/domain/services/grace/grace-period';

describe('the Grace Period setting', () => {
  it('takes whole days from 15 to 60', () => {
    for (const stored of [15, 20, 60]) {
      expect(parseGracePeriod({ stored })).toEqual({
        graceDays: stored,
        isInvalid: false,
      });
    }
  });

  it('is 15, and invalid, when unset, out of bounds, fractional or not a number', () => {
    for (const stored of [undefined, 7, 14, 61, 20.5, 'x', '20', null]) {
      expect(parseGracePeriod({ stored })).toEqual({
        graceDays: 15,
        isInvalid: true,
      });
    }
  });
});
