import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { paymentConfirmedStepOf } from '@/modules/billing/domain/services/invoice/payment-confirmed-step';
import type {
  AwaitedInvoice,
  PaymentConfirmedStepInput,
} from '@/modules/billing/domain/services/invoice/payment-confirmed-step.types';

const instant = (value: string) => parseInstant({ value });
/** Fri 05/03/2027, 09:00 in São Paulo. */
const LEARNT_AT = instant('2027-03-05T12:00:00.000Z');
const SECOND_BEFORE_24_H = instant('2027-03-06T11:59:59.000Z');
const AT_24_H = instant('2027-03-06T12:00:00.000Z');

const invoiceIn = (
  state: AwaitedInvoice['state'],
  over: Partial<AwaitedInvoice> = {},
): AwaitedInvoice => ({
  state,
  cancelRequestedAt: null,
  cancelDeniedAt: null,
  ...over,
});

const step = (over: Partial<PaymentConfirmedStepInput>) =>
  paymentConfirmedStepOf({
    waitsSince: LEARNT_AT,
    invoice: null,
    willBeIssued: true,
    hasLink: true,
    at: SECOND_BEFORE_24_H,
    ...over,
  });

describe('paymentConfirmedStepOf', () => {
  it('sends an authorised invoice with its link', () => {
    const invoice = invoiceIn('authorised');
    expect(step({ invoice, at: LEARNT_AT })).toBe('ready');
    expect(step({ invoice, at: AT_24_H })).toBe('ready');
  });

  it('waits up to 24 h for a link that was not read', () => {
    const invoice = invoiceIn('authorised');
    expect(step({ invoice, hasLink: false })).toBe('wait');
    expect(step({ invoice, hasLink: false, at: AT_24_H })).toBe('later');
  });

  it('waits up to 24 h while the invoice is not valid', () => {
    for (const state of ['waiting', 'sent', 'refused', 'cancelled'] as const) {
      const invoice = invoiceIn(state);
      expect(step({ invoice }), state).toBe('wait');
      expect(step({ invoice, at: AT_24_H }), state).toBe('later');
    }
  });

  it('waits for a cancellation asked for, until the city denies it', () => {
    const asked = { cancelRequestedAt: LEARNT_AT };
    const invoice = invoiceIn('authorised', asked);
    expect(step({ invoice })).toBe('wait');
    expect(step({ invoice, at: AT_24_H })).toBe('later');
    const denied = invoiceIn('authorised', {
      ...asked,
      cancelDeniedAt: SECOND_BEFORE_24_H,
    });
    expect(step({ invoice: denied })).toBe('ready');
  });

  it('waits up to 24 h for a row still to be made', () => {
    expect(step({})).toBe('wait');
    expect(step({ at: AT_24_H })).toBe('later');
  });

  it('sends at once, without a word about it, once none is coming', () => {
    const none = { willBeIssued: false };
    expect(step({ ...none, at: LEARNT_AT })).toBe('no-invoice');
    expect(step({ ...none, at: AT_24_H })).toBe('no-invoice');
    // Its row is made: switching invoices off doesn't stop it.
    expect(step({ ...none, invoice: invoiceIn('sent') })).toBe('wait');
  });
});
