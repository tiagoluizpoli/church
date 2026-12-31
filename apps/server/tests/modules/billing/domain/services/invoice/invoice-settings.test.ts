import { describe, expect, it } from 'vitest';
import { readInvoiceSettings } from '@/modules/billing/domain/services/invoice/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';

const FROM = '2027-03-01';

const read = (input: Partial<Parameters<typeof readInvoiceSettings>[0]>) =>
  readInvoiceSettings({
    provider: 'fake',
    storedOpensOn: FROM,
    storedTaxValues: MADE_UP_TAX_VALUES,
    ...input,
  });

const without = (key: string) =>
  Object.fromEntries(
    Object.entries(MADE_UP_TAX_VALUES).filter(([name]) => name !== key),
  );

describe('readInvoiceSettings', () => {
  it('is on with a provider, the start date and complete values', () => {
    expect(read({})).toEqual({
      isOn: true,
      provider: 'fake',
      opensOn: FROM,
      taxValues: MADE_UP_TAX_VALUES,
      startDateProblem: null,
      taxValueProblems: [],
    });
  });

  it('is off with no start date, still giving the values', () => {
    expect(read({ storedOpensOn: undefined })).toEqual({
      isOn: false,
      provider: 'fake',
      opensOn: null,
      taxValues: MADE_UP_TAX_VALUES,
      startDateProblem: null,
      taxValueProblems: [],
    });
  });

  it('is off with neither row set, which is no problem of the start date', () => {
    expect(
      read({ storedOpensOn: undefined, storedTaxValues: undefined }),
    ).toEqual({
      isOn: false,
      provider: 'fake',
      opensOn: null,
      taxValues: null,
      startDateProblem: null,
      taxValueProblems: [
        { setting: 'billing_invoice_tax_values', why: 'is missing' },
      ],
    });
  });

  it('keeps a wrong start date and a missing tax value apart', () => {
    expect(
      read({ storedOpensOn: 'soon', storedTaxValues: without('issRate') }),
    ).toEqual({
      isOn: false,
      provider: 'fake',
      opensOn: null,
      taxValues: null,
      startDateProblem: {
        setting: 'billing_invoices_from',
        why: 'must be a day, yyyy-MM-dd',
      },
      taxValueProblems: [{ setting: 'issRate', why: 'is missing' }],
    });
  });

  it('is off with no provider', () => {
    expect(read({ provider: null })).toEqual({
      isOn: false,
      provider: null,
      opensOn: FROM,
      taxValues: MADE_UP_TAX_VALUES,
      startDateProblem: null,
      taxValueProblems: [],
    });
  });

  it.each([
    'serviceCode',
    'serviceName',
    'retainIss',
    'issRate',
    'otherRates',
  ])('is off with a date and %s missing, naming it', (key) => {
    expect(read({ storedTaxValues: without(key) })).toEqual({
      isOn: false,
      provider: 'fake',
      opensOn: FROM,
      taxValues: null,
      startDateProblem: null,
      taxValueProblems: [{ setting: key, why: 'is missing' }],
    });
  });

  it('is off with retainIss true, naming it and saying why', () => {
    const { isOn, taxValueProblems } = read({
      storedTaxValues: { ...MADE_UP_TAX_VALUES, retainIss: true },
    });
    expect(isOn).toBe(false);
    expect(taxValueProblems).toEqual([
      {
        setting: 'retainIss',
        why: 'must be false: an invoice saying ISS was withheld on a Bill paid in full would be wrong',
      },
    ]);
  });

  it('names each of the other rates that is left out, not given as null', () => {
    const { taxValueProblems } = read({
      storedTaxValues: { ...MADE_UP_TAX_VALUES, otherRates: { pis: null } },
    });
    expect(taxValueProblems).toEqual(
      ['cofins', 'csll', 'inss', 'ir'].map((rate) => ({
        setting: `otherRates.${rate}`,
        why: 'is missing',
      })),
    );
  });

  it('needs no optional code', () => {
    const settings = read({ storedTaxValues: without('optionalCodes') });
    expect(settings.isOn).toBe(true);
    expect(settings.taxValues).toEqual({
      ...without('optionalCodes'),
      optionalCodes: {},
    });
  });

  it.each([
    ['serviceCode', ' ', 'must be a text that is not blank'],
    ['serviceName', 7, 'must be a text that is not blank'],
    ['retainIss', 'false', 'must be false'],
    ['issRate', '11.5', 'must be a percentage from 0 to 100'],
    ['issRate', -1, 'must be a percentage from 0 to 100'],
    ['issRate', 100.5, 'must be a percentage from 0 to 100'],
    ['issRate', null, 'must be a percentage from 0 to 100'],
    ['otherRates', 'none', 'must be an object'],
    ['optionalCodes', null, 'must be an object'],
  ])('is off with a wrong %s (%j), naming it', (key, value, why) => {
    const { isOn, taxValues, taxValueProblems } = read({
      storedTaxValues: { ...MADE_UP_TAX_VALUES, [key]: value },
    });
    expect(isOn).toBe(false);
    expect(taxValues).toBeNull();
    expect(taxValueProblems).toEqual([{ setting: key, why }]);
  });

  it('names a wrong rate or code inside its group', () => {
    const { taxValueProblems } = read({
      storedTaxValues: {
        ...MADE_UP_TAX_VALUES,
        otherRates: { ...MADE_UP_TAX_VALUES.otherRates, pis: 'x' },
        optionalCodes: { nbsCode: null },
      },
    });
    expect(taxValueProblems).toEqual([
      {
        setting: 'otherRates.pis',
        why: 'must be a percentage from 0 to 100, or null to leave it out',
      },
      {
        setting: 'optionalCodes.nbsCode',
        why: 'must be a text that is not blank',
      },
    ]);
  });

  it('names a key it does not know, so a typo is not lost', () => {
    const { isOn, taxValueProblems } = read({
      storedTaxValues: {
        ...MADE_UP_TAX_VALUES,
        optionalCodes: { nbsCod: 'MADE-UP' },
        issrate: 1,
      },
    });
    expect(isOn).toBe(false);
    expect(taxValueProblems).toEqual([
      { setting: 'optionalCodes.nbsCod', why: 'is not a known value' },
      { setting: 'issrate', why: 'is not a known value' },
    ]);
  });

  it.each([
    [undefined, 'is missing'],
    ['text', 'must be an object'],
  ])('names the whole row when it is %j', (storedTaxValues, why) => {
    expect(read({ storedTaxValues }).taxValueProblems).toEqual([
      { setting: 'billing_invoice_tax_values', why },
    ]);
  });

  it.each([
    '01/03/2027',
    '2027-02-30',
    20270301,
    null,
  ])('is off with a start date that is no day (%j), naming the row', (storedOpensOn) => {
    expect(read({ storedOpensOn })).toEqual({
      isOn: false,
      provider: 'fake',
      opensOn: null,
      taxValues: MADE_UP_TAX_VALUES,
      startDateProblem: {
        setting: 'billing_invoices_from',
        why: 'must be a day, yyyy-MM-dd',
      },
      taxValueProblems: [],
    });
  });
});
