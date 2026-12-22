import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { proRate } from '@/modules/billing/domain/services/bill/pro-rating';

const from = (value: string) => parseCalendarDay({ value });

describe('pro-rating a month from the day a Module costs money', () => {
  it('counts that day too: R$ 69 from 28/12 is R$ 8,90 for 4 of 31 days', () => {
    expect(proRate({ priceReais: 69, from: from('2026-12-28') })).toEqual({
      days: 4,
      amountCentavos: 890,
    });
  });

  it('R$ 99 from 28/12 is R$ 12,77', () => {
    expect(proRate({ priceReais: 99, from: from('2026-12-28') })).toEqual({
      days: 4,
      amountCentavos: 1277,
    });
  });

  it('rounds to the nearest centavo: R$ 99 × 22/31 is R$ 70,258… → R$ 70,26', () => {
    expect(proRate({ priceReais: 99, from: from('2026-12-10') })).toEqual({
      days: 22,
      amountCentavos: 7026,
    });
  });

  it('takes the days of the month it falls in: R$ 50 from 15/02/2027 is 14 of 28', () => {
    expect(proRate({ priceReais: 50, from: from('2027-02-15') })).toEqual({
      days: 14,
      amountCentavos: 2500,
    });
  });
});
