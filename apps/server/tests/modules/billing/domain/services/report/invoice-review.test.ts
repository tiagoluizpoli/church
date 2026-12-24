import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { invoiceReviewLineOf } from '@/modules/billing/domain/services/report/invoice-review';
import type { ReviewedInvoice } from '@/modules/billing/domain/services/report/invoice-review.types';

const instant = (value: string) => parseInstant({ value });
const month = parseCalendarDay({ value: '2027-03-01' });
const createdAt = instant('2027-03-05T12:00:00.000Z');
const DAY_LATER = instant('2027-03-06T12:00:00.000Z');
const ALMOST = instant('2027-03-06T11:59:00.000Z');

const lineOf = (over: Partial<ReviewedInvoice>, at = DAY_LATER) =>
  invoiceReviewLineOf({
    invoice: {
      month,
      status: 'paid',
      forgivenReason: null,
      state: 'authorised',
      createdAt,
      cancelRequestedAt: null,
      cancelDeniedAt: null,
      ...over,
    },
    at,
  });

describe('the Review line of an invoice', () => {
  it('none for a valid one of a paid Bill, or a cancelled one', () => {
    expect(lineOf({})).toBeNull();
    expect(lineOf({ cancelRequestedAt: createdAt })).toBeNull();
    expect(lineOf({ state: 'cancelled' })).toBeNull();
  });

  it('refused at once, but only while the Bill is paid', () => {
    expect(lineOf({ state: 'refused' }, createdAt)).toEqual({
      kind: 'refused',
      month,
      createdAt,
    });
    expect(lineOf({ state: 'refused', status: 'unpaid' })).toBeNull();
  });

  it.each(['waiting', 'sent'] as const)('%s: late at 24 hours', (state) => {
    expect(lineOf({ state }, ALMOST)).toBeNull();
    expect(lineOf({ state })).toEqual({ kind: 'late', month, createdAt });
  });

  it('valid on a Bill not paid, with where its cancellation stands', () => {
    const waived = {
      status: 'forgiven',
      forgivenReason: 'waived',
    } as const;
    const valid = { kind: 'valid', month, ...waived };
    const asked = { ...waived, cancelRequestedAt: createdAt };
    expect(lineOf(waived)).toEqual({ ...valid, cancellation: 'none' });
    expect(lineOf(asked)).toEqual({ ...valid, cancellation: 'asked' });
    expect(lineOf({ ...asked, cancelDeniedAt: DAY_LATER })).toEqual({
      ...valid,
      cancellation: 'denied',
    });
  });

  it('denied on a paid Bill too', () => {
    expect(
      lineOf({ cancelRequestedAt: createdAt, cancelDeniedAt: DAY_LATER }),
    ).toEqual({
      kind: 'valid',
      month,
      status: 'paid',
      forgivenReason: null,
      cancellation: 'denied',
    });
  });
});
