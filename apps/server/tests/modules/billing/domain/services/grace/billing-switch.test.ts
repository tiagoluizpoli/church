import { describe, expect, it } from 'vitest';
import { parseBillingSwitch } from '@/modules/billing/domain/services/grace/billing-switch';

describe('the billing switch as stored (#1912)', () => {
  it('is off once the server started with billing off', () => {
    expect(parseBillingSwitch({ stored: 'off' })).toEqual({
      isOff: true,
      backOnAt: null,
    });
  });

  it('keeps the moment billing came back on', () => {
    expect(
      parseBillingSwitch({ stored: { onSince: '2027-02-03T13:00:00.000Z' } }),
    ).toEqual({ isOff: false, backOnAt: '2027-02-03T13:00:00.000Z' });
  });

  it.each([
    undefined,
    null,
    'on',
    { onSince: '03/02/2027' },
    {},
  ])('reads %j as never off', (stored) => {
    expect(parseBillingSwitch({ stored })).toEqual({
      isOff: false,
      backOnAt: null,
    });
  });
});
