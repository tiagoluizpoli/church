import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { serviceInvoiceStandingOf } from '@/modules/billing/domain/services/invoice/service-invoice-standing';
import type { StoredServiceInvoiceState } from '@/modules/billing/domain/services/invoice/service-invoice-standing.types';

const instant = (value: string) => parseInstant({ value });
/** Fri 05/03/2027, 09:00 in São Paulo. */
const CREATED_AT = instant('2027-03-05T12:00:00.000Z');
const SECOND_BEFORE_24_H = instant('2027-03-06T11:59:59.000Z');
const AT_24_H = instant('2027-03-06T12:00:00.000Z');

const standingAt = (state: StoredServiceInvoiceState, at = AT_24_H) =>
  serviceInvoiceStandingOf({
    invoice: { state, createdAt: CREATED_AT },
    isBillPaid: true,
    willBeIssued: true,
    at,
  });

/** The same try on a Bill refunded since, or refunded and then waived. */
const unpaidStandingAt = (state: StoredServiceInvoiceState, at = AT_24_H) =>
  serviceInvoiceStandingOf({
    invoice: { state, createdAt: CREATED_AT },
    isBillPaid: false,
    willBeIssued: false,
    at,
  });

describe('serviceInvoiceStandingOf', () => {
  it('is late from 24 h on while not authorised, issuing until then', () => {
    expect(standingAt('waiting', SECOND_BEFORE_24_H)).toBe('issuing');
    expect(standingAt('sent', SECOND_BEFORE_24_H)).toBe('issuing');
    expect(standingAt('waiting')).toBe('late');
    expect(standingAt('sent')).toBe('late');
  });

  it('is what the city answered, whatever its age', () => {
    expect(standingAt('refused', CREATED_AT)).toBe('late');
    expect(standingAt('authorised')).toBe('ready');
    expect(standingAt('cancelled')).toBe('cancelled');
  });

  it('is issuing with no try yet for a Bill that will get one, else nothing', () => {
    const none = { invoice: null, isBillPaid: true, at: AT_24_H };
    expect(serviceInvoiceStandingOf({ ...none, willBeIssued: true })).toBe(
      'issuing',
    );
    expect(
      serviceInvoiceStandingOf({ ...none, willBeIssued: false }),
    ).toBeNull();
  });

  it('is nothing for a waiting or refused try once the Bill is no longer paid', () => {
    expect(unpaidStandingAt('waiting', SECOND_BEFORE_24_H)).toBeNull();
    expect(unpaidStandingAt('waiting')).toBeNull();
    expect(unpaidStandingAt('refused')).toBeNull();
  });

  it('keeps what the city may still hold, whatever the Bill is now', () => {
    expect(unpaidStandingAt('sent', SECOND_BEFORE_24_H)).toBe('issuing');
    expect(unpaidStandingAt('sent')).toBe('late');
    expect(unpaidStandingAt('authorised')).toBe('ready');
    expect(unpaidStandingAt('cancelled')).toBe('cancelled');
  });
});
