import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  cancelRefusalOf,
  issueRefusalOf,
} from '@/modules/billing/domain/services/invoice/operator-invoice-refusal';
import type {
  AskedBill,
  AskedInvoice,
} from '@/modules/billing/domain/services/invoice/operator-invoice-refusal.types';

const AT = parseInstant({ value: '2027-03-06T12:00:00.000Z' });
const PAID: AskedBill = {
  status: 'paid',
  forgivenReason: null,
  totalCentavos: 9900,
  hasPayer: true,
};
const REFUSED: AskedInvoice = {
  state: 'refused',
  provider: 'fake',
  cancelRequestedAt: null,
  cancelDeniedAt: null,
};
const AUTHORISED: AskedInvoice = { ...REFUSED, state: 'authorised' };

describe('why issue-invoice adds nothing', () => {
  const refusalOf = (
    bill: Partial<AskedBill>,
    invoice: AskedInvoice | null = null,
    tries = invoice ? [invoice] : [],
  ) =>
    issueRefusalOf({
      bill: { ...PAID, ...bill },
      invoice,
      tries,
      configured: 'fake',
    });

  it('nothing refuses a paid Bill with no invoice, or a dead one', () => {
    expect(refusalOf({})).toBeNull();
    expect(refusalOf({}, REFUSED)).toBeNull();
    expect(refusalOf({}, { ...REFUSED, state: 'cancelled' })).toBeNull();
  });

  it.each([
    ['unpaid', null],
    ['nothing-to-pay', null],
    ['forgiven', 'waived'],
    ['forgiven', 'below_minimum'],
  ] as const)('a Bill that is %s (%s)', (status, forgivenReason) => {
    expect(refusalOf({ status, forgivenReason })).toEqual({
      kind: 'not-paid',
      status,
      forgivenReason,
    });
  });

  it('a paid Bill of R$ 0', () => {
    expect(refusalOf({ totalCentavos: 0 })).toEqual({
      kind: 'not-paid',
      status: 'nothing-to-pay',
      forgivenReason: null,
    });
  });

  it.each([
    'waiting',
    'sent',
    'authorised',
  ] as const)('an invoice that is %s', (state) => {
    expect(refusalOf({}, { ...REFUSED, state })).toEqual({
      kind: 'live',
      state,
    });
  });

  it("another provider's try, also an older one", () => {
    expect(
      refusalOf({}, REFUSED, [REFUSED, { ...REFUSED, provider: 'asaas' }]),
    ).toEqual({
      kind: 'other-provider',
      invoiceProvider: 'asaas',
      configured: 'fake',
    });
  });

  it('a Bill with no payer', () => {
    expect(refusalOf({ hasPayer: false })).toEqual({ kind: 'no-payer' });
  });
});

describe('why cancel-invoice asks for nothing', () => {
  const refusalOf = (invoice: AskedInvoice | null) =>
    cancelRefusalOf({ invoice, configured: 'fake' });

  it('nothing refuses an authorised one', () => {
    expect(refusalOf(AUTHORISED)).toBeNull();
  });

  it('no invoice', () => {
    expect(refusalOf(null)).toEqual({ kind: 'no-invoice' });
  });

  it.each([
    'waiting',
    'sent',
    'refused',
    'cancelled',
  ] as const)('one that is %s', (state) => {
    expect(refusalOf({ ...REFUSED, state })).toEqual({
      kind: 'not-authorised',
      state,
    });
  });

  it('one asked for already, and one denied', () => {
    const asked = { ...AUTHORISED, cancelRequestedAt: AT };
    expect(refusalOf(asked)).toEqual({ kind: 'cancellation-asked', at: AT });
    expect(refusalOf({ ...asked, cancelDeniedAt: AT })).toEqual({
      kind: 'cancellation-denied',
    });
  });

  it("another provider's", () => {
    expect(refusalOf({ ...AUTHORISED, provider: 'asaas' })).toEqual({
      kind: 'other-provider',
      invoiceProvider: 'asaas',
      configured: 'fake',
    });
  });
});
