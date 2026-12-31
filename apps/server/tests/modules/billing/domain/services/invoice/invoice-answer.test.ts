import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { ProviderInvoiceState } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import {
  adoptedInvoiceOf,
  rowAfterAnswer,
} from '@/modules/billing/domain/services/invoice/invoice-answer';
import type { InvoiceRowState } from '@/modules/billing/domain/services/invoice/invoice-answer.types';

const at = (time: string) =>
  parseInstant({ value: `2027-03-05T${time}:00.000Z` });
const NOON = at('12:00');
const ONE = at('13:00');

const invoice = (state: ProviderInvoiceState, invoiceId = 'inv-1') => ({
  invoiceId,
  customerId: 'cus-1',
  reference: 'church-nfse-x',
  amountCentavos: 9900,
  issuedOn: parseCalendarDay({ value: '2027-03-05' }),
  state,
});
const WAITING: InvoiceRowState = {
  state: 'waiting',
  sentAt: null,
  stateReadAt: null,
  providerInvoiceId: null,
  providerCustomerId: null,
  cancelRequestedAt: null,
  cancelDeniedAt: null,
};
const SENT: InvoiceRowState = {
  state: 'sent',
  sentAt: NOON,
  stateReadAt: NOON,
  providerInvoiceId: 'inv-1',
  providerCustomerId: 'cus-1',
  cancelRequestedAt: null,
  cancelDeniedAt: null,
};
const AUTHORISED: InvoiceRowState = { ...SENT, state: 'authorised' };

describe('what an answer makes of our row', () => {
  it('sends a waiting one', () => {
    expect(
      rowAfterAnswer({
        row: WAITING,
        invoice: invoice('issuing'),
        readAt: NOON,
      }),
    ).toEqual(SENT);
  });

  it.each([
    ['issuing', { state: 'sent' }],
    ['authorised', { state: 'authorised' }],
    ['refused', { state: 'refused' }],
    ['cancelling', { state: 'authorised', cancelRequestedAt: ONE }],
    ['cancelled', { state: 'cancelled', cancelRequestedAt: ONE }],
    [
      'cancel-denied',
      { state: 'authorised', cancelRequestedAt: ONE, cancelDeniedAt: ONE },
    ],
  ] as const)('reads %s from an authorised one', (state, changed) => {
    expect(
      rowAfterAnswer({ row: AUTHORISED, invoice: invoice(state), readAt: ONE }),
    ).toEqual({ ...AUTHORISED, stateReadAt: ONE, ...changed });
  });

  it('keeps when the cancellation was requested, not when it finished', () => {
    const requested = { ...AUTHORISED, cancelRequestedAt: NOON };
    expect(
      rowAfterAnswer({
        row: requested,
        invoice: invoice('cancelled'),
        readAt: ONE,
      }),
    ).toMatchObject({ state: 'cancelled', cancelRequestedAt: NOON });
  });

  it('counts a panel cancellation after a denial from when it is first seen', () => {
    const denied = {
      ...AUTHORISED,
      cancelRequestedAt: at('10:00'),
      cancelDeniedAt: at('11:00'),
    };
    expect(
      rowAfterAnswer({
        row: denied,
        invoice: invoice('cancelled'),
        readAt: ONE,
      }),
    ).toMatchObject({
      state: 'cancelled',
      cancelRequestedAt: ONE,
      cancelDeniedAt: null,
    });
  });

  it('changes nothing on an answer read earlier than the one it holds', () => {
    const read = { ...AUTHORISED, stateReadAt: ONE };
    expect(
      rowAfterAnswer({ row: read, invoice: invoice('issuing'), readAt: NOON }),
    ).toBeNull();
  });

  it('changes nothing on another invoice than its own', () => {
    expect(
      rowAfterAnswer({
        row: SENT,
        invoice: invoice('authorised', 'inv-2'),
        readAt: ONE,
      }),
    ).toBeNull();
  });
});

describe('a row whose own invoice is dead, on another of its reference', () => {
  const CANCELLED: InvoiceRowState = {
    ...SENT,
    state: 'cancelled',
    cancelRequestedAt: NOON,
  };
  const REFUSED: InvoiceRowState = { ...SENT, state: 'refused' };

  it.each([
    ['refused', 'issuing', REFUSED, 'sent'],
    ['refused', 'authorised', REFUSED, 'authorised'],
    ['cancelled', 'issuing', CANCELLED, 'sent'],
    ['cancelled', 'authorised', CANCELLED, 'authorised'],
  ] as const)('%s, starts clean on one %s', (_name, state, row, ours) => {
    expect(
      rowAfterAnswer({ row, invoice: invoice(state, 'inv-2'), readAt: ONE }),
    ).toEqual({
      state: ours,
      sentAt: ONE,
      stateReadAt: ONE,
      providerInvoiceId: 'inv-2',
      providerCustomerId: 'cus-1',
      cancelRequestedAt: null,
      cancelDeniedAt: null,
    });
  });

  it.each([
    'refused',
    'cancelled',
  ] as const)('stays when the other is %s', (state) => {
    for (const row of [REFUSED, CANCELLED]) {
      expect(
        rowAfterAnswer({ row, invoice: invoice(state, 'inv-2'), readAt: ONE }),
      ).toBeNull();
    }
  });

  it('stays on an answer read earlier than the one it holds', () => {
    expect(
      rowAfterAnswer({
        row: { ...REFUSED, stateReadAt: ONE },
        invoice: invoice('authorised', 'inv-2'),
        readAt: NOON,
      }),
    ).toBeNull();
  });

  it.each([
    ['refused', 'inv-2'],
    ['cancelled', 'inv-2'],
    ['authorised', undefined],
  ] as const)('that the same read shows its own %s, holds %s', (own, holds) => {
    const after = rowAfterAnswer({
      row: AUTHORISED,
      own: invoice(own),
      invoice: invoice('authorised', 'inv-2'),
      readAt: ONE,
    });
    expect(after?.providerInvoiceId).toBe(holds);
  });
});

describe('which of the invoices found by one reference is adopted', () => {
  it.each([
    ['the oldest', ['issuing', 'issuing'], 'inv-0'],
    ['the oldest live one', ['refused', 'authorised', 'issuing'], 'inv-1'],
    ['the oldest of the dead', ['refused', 'cancelled'], 'inv-0'],
  ] as const)('%s', (_name, states, expected) => {
    const invoices = states.map((state, index) =>
      invoice(state, `inv-${index}`),
    );
    expect(adoptedInvoiceOf({ invoices })?.invoiceId).toBe(expected);
  });

  it.each([
    ['its own while live', ['issuing', 'issuing'], 'inv-1'],
    ['the live one when its own is dead', ['issuing', 'refused'], 'inv-0'],
    ['its own when all are dead', ['cancelled', 'refused'], 'inv-1'],
  ] as const)('for a row that holds the second, %s', (_name, states, expected) => {
    const invoices = states.map((state, index) =>
      invoice(state, `inv-${index}`),
    );
    expect(adoptedInvoiceOf({ invoices, ownId: 'inv-1' })?.invoiceId).toBe(
      expected,
    );
  });

  it('is none when nothing is found', () => {
    expect(adoptedInvoiceOf({ invoices: [] })).toBeUndefined();
  });
});
