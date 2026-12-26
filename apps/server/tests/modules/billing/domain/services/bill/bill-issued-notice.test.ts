import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  billIssuedStep,
  sendsMoneyNotices,
} from '@/modules/billing/domain/services/bill/bill-issued-notice';
import type { BillIssuedFacts } from '@/modules/billing/domain/services/bill/bill-issued-notice.types';

/** 00:05 on 01/04/2027 in São Paulo. */
const ISSUED_AT = parseInstant({ value: '2027-04-01T03:05:00.000Z' });
const at = (value: string) => parseInstant({ value });

const BILL: BillIssuedFacts = {
  churchId: 'c4444444-1791-4444-8444-444444444444',
  status: 'unpaid',
  totalCentavos: 9900,
  issuedAt: ISSUED_AT,
  hadPayer: true,
  hasCharge: false,
  toldAt: null,
  emailedAt: null,
};

const stepOf = (bill: Partial<BillIssuedFacts>, when = ISSUED_AT) =>
  billIssuedStep({ bill: { ...BILL, ...bill }, at: when, fallbackHours: 6 });

describe('billIssuedStep', () => {
  it('waits for the charge while the provider has had less than 6 hours', () => {
    expect(stepOf({}, at('2027-04-01T09:04:59.999Z'))).toEqual({
      tell: null,
      email: false,
    });
  });

  it('tells the Owner and Finance with the link, and the billing email, once the charge exists', () => {
    expect(stepOf({ hasCharge: true })).toEqual({ tell: 'ready', email: true });
  });

  it('tells at once with no Billing Profile at issue, and emails nobody', () => {
    expect(stepOf({ hadPayer: false })).toEqual({
      tell: 'no-profile',
      email: false,
    });
  });

  it('tells without the link 6 hours after issue with no charge, and emails nobody', () => {
    expect(stepOf({}, at('2027-04-01T09:05:00.000Z'))).toEqual({
      tell: 'later',
      email: false,
    });
  });

  it('sends the billing email once a later charge exists, and tells nobody twice', () => {
    const told = { toldAt: at('2027-04-01T09:05:00.000Z') };
    expect(stepOf({ ...told, hasCharge: true })).toEqual({
      tell: null,
      email: true,
    });
    expect(
      stepOf({ ...told, hasCharge: true, emailedAt: told.toldAt }),
    ).toEqual({ tell: null, email: false });
  });

  it('sends nothing for a R$ 0, forgiven, paid or Church-less Bill', () => {
    const nothing = { tell: null, email: false };
    expect(stepOf({ hasCharge: true, totalCentavos: 0 })).toEqual(nothing);
    expect(stepOf({ hasCharge: true, status: 'forgiven' })).toEqual(nothing);
    expect(stepOf({ hasCharge: true, status: 'nothing-to-pay' })).toEqual(
      nothing,
    );
    expect(stepOf({ hasCharge: true, status: 'paid' })).toEqual(nothing);
    expect(stepOf({ hadPayer: false, churchId: null })).toEqual(nothing);
  });
});

describe('sendsMoneyNotices', () => {
  it('is true only for a Bill with a Church that costs something', () => {
    expect(sendsMoneyNotices({ bill: BILL })).toBe(true);
    expect(sendsMoneyNotices({ bill: { ...BILL, totalCentavos: 0 } })).toBe(
      false,
    );
    expect(sendsMoneyNotices({ bill: { ...BILL, churchId: null } })).toBe(
      false,
    );
  });
});
