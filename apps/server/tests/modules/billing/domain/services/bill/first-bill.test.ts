import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { firstBillFrom } from '@/modules/billing/domain/services/bill/first-bill';

const SAO_PAULO = 'America/Sao_Paulo';

const firstBill = (effectiveFrom: string, timeZone = SAO_PAULO) =>
  firstBillFrom({
    effectiveFrom: parseInstant({ value: effectiveFrom }),
    timeZone,
  });

describe('the first Bill a price reaches', () => {
  it('is the next 1st for a price that takes effect during a month', () => {
    expect(firstBill('2027-01-20T15:00:00.000Z')).toBe('2027-02-01');
  });

  it('is that Bill itself for a price in effect at 00:00 on its 1st, in the Church’s time zone', () => {
    expect(firstBill('2027-02-01T03:00:00.000Z')).toBe('2027-02-01');
    expect(firstBill('2027-02-01T02:00:00.000Z')).toBe('2027-02-01');
  });

  it('misses a Bill issued a moment before the price takes effect', () => {
    expect(firstBill('2027-02-01T03:00:01.000Z')).toBe('2027-03-01');
    // 01:00 on 01/02 in UTC: an hour after that Church's Bill was issued.
    expect(firstBill('2027-02-01T01:00:00.000Z', 'UTC')).toBe('2027-03-01');
  });
});
