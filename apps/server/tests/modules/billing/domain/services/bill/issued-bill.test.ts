import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';
import { issuedBillOf } from '@/modules/billing/domain/services/bill/issued-bill';
import type { NextBill } from '@/modules/billing/domain/services/bill/next-bill.types';

const SAO_PAULO = 'America/Sao_Paulo';
/** 00:00 on 01/04/2027 in São Paulo. */
const APRIL_FIRST = parseInstant({ value: '2027-04-01T03:00:00.000Z' });

const PAYER: BillingProfile = {
  legalName: 'Igreja Esperança',
  documentType: 'cnpj',
  document: '12ABC34501DE35',
  email: 'financeiro@example.com',
  address: {
    street: 'Rua das Flores',
    number: '10',
    complement: null,
    bairro: 'Centro',
    city: 'São Paulo',
    uf: 'SP',
    cep: '01001000',
  },
};

/** April's calculation: 15–31/03 pro-rated, and April in full. */
const APRIL: NextBill = {
  issuedOn: parseCalendarDay({ value: '2027-04-01' }),
  dueOn: parseCalendarDay({ value: '2027-04-10' }),
  memberCount: 212,
  memberRange: { position: 2, from: 151, upTo: 500 },
  lines: [
    {
      module: 'scheduling',
      kind: 'pro-rated',
      days: 17,
      unitPriceReais: 99,
      amountCentavos: 5429,
    },
    {
      module: 'scheduling',
      kind: 'full',
      days: 30,
      unitPriceReais: 99,
      amountCentavos: 9900,
    },
  ],
  notes: [],
  totalCentavos: 15329,
};

const NOTHING: NextBill = { ...APRIL, lines: [], totalCentavos: 0 };

/** The provider's smallest charge, R$ 5,00 (the fake's and the Asaas adapter's). */
const MINIMUM_CHARGE_CENTS = 500;

/** 31/03 alone, pro-rated: R$ 99 × 1 / 31 = 319.35, rounded half-up to 319 centavos. */
const LAST_DAY_ONLY: NextBill = {
  ...APRIL,
  lines: [
    {
      module: 'scheduling',
      kind: 'pro-rated',
      days: 1,
      unitPriceReais: 99,
      amountCentavos: 319,
    },
  ],
  totalCentavos: 319,
};

const issue = (
  bill: NextBill,
  hasPaidModuleOn = true,
  issuedAt = APRIL_FIRST,
) =>
  issuedBillOf({
    bill,
    issuedAt,
    timeZone: SAO_PAULO,
    hasPaidModuleOn,
    churchName: 'Igreja Esperança',
    payer: PAYER,
    minimumChargeCents: MINIMUM_CHARGE_CENTS,
  });

describe('the Bill issued for a month', () => {
  it('keeps each line with the days it covers, the payer and the Church’s name', () => {
    expect(issue(APRIL)).toEqual({
      month: '2027-04-01',
      issuedAt: APRIL_FIRST,
      dueOn: '2027-04-10',
      memberCount: 212,
      memberRange: { position: 2, from: 151, upTo: 500 },
      lines: [
        {
          ...APRIL.lines[0],
          firstDay: '2027-03-15',
          lastDay: '2027-03-31',
        },
        {
          ...APRIL.lines[1],
          firstDay: '2027-04-01',
          lastDay: '2027-04-30',
        },
      ],
      totalCentavos: 15329,
      churchName: 'Igreja Esperança',
      payer: PAYER,
      status: 'unpaid',
    });
  });

  it('keeps an O3 line on the days up to the day before the Lock', () => {
    const february: NextBill = {
      ...APRIL,
      issuedOn: parseCalendarDay({ value: '2027-02-01' }),
      lines: [
        {
          module: 'scheduling',
          kind: 'pro-rated',
          days: 20,
          unitPriceReais: 99,
          amountCentavos: 6387,
          throughDay: parseCalendarDay({ value: '2027-01-24' }),
        },
      ],
      totalCentavos: 6387,
    };

    expect(issue(february)?.lines).toEqual([
      expect.objectContaining({
        firstDay: '2027-01-05',
        lastDay: '2027-01-24',
        amountCentavos: 6387,
      }),
    ]);
  });

  it('is due nine days after a late issue', () => {
    // 00:00 on 02/04 in São Paulo.
    const issuedAt = parseInstant({ value: '2027-04-02T03:00:00.000Z' });

    expect(issue(APRIL, true, issuedAt)?.dueOn).toBe('2027-04-11');
  });

  it('is R$ 0 and nothing to pay with a paid Module on and no line', () => {
    expect(issue(NOTHING)).toEqual(
      expect.objectContaining({
        lines: [],
        totalCentavos: 0,
        status: 'nothing-to-pay',
      }),
    );
  });

  it('does not exist with no line and no paid Module on', () => {
    expect(issue(NOTHING, false)).toBeNull();
  });

  it('exists for a pro-rated part alone with no paid Module on', () => {
    const bill = {
      ...APRIL,
      lines: APRIL.lines.slice(0, 1),
      totalCentavos: 5429,
    };

    expect(issue(bill, false)?.totalCentavos).toBe(5429);
  });

  it("is forgiven below the provider's minimum, keeping its lines and total (N1)", () => {
    expect(issue(LAST_DAY_ONLY, false)).toEqual(
      expect.objectContaining({
        lines: [
          {
            ...LAST_DAY_ONLY.lines[0],
            firstDay: '2027-03-31',
            lastDay: '2027-03-31',
          },
        ],
        totalCentavos: 319,
        status: 'forgiven',
        forgivenReason: 'below_minimum',
      }),
    );
  });

  it('owes a Bill of exactly the minimum', () => {
    const bill = { ...LAST_DAY_ONLY, totalCentavos: MINIMUM_CHARGE_CENTS };

    expect(issue(bill)).toEqual(
      expect.not.objectContaining({ forgivenReason: expect.anything() }),
    );
    expect(issue(bill)?.status).toBe('unpaid');
  });
});
