import { describe, expect, it } from 'vitest';
import {
  isValidBillingDocument,
  normaliseBillingDocument,
} from '@/modules/billing/domain/services/profile/billing-document';

describe('a billing document as typed', () => {
  it.each([
    ['529.982.247-25', '52998224725'],
    ['12.abc.345/01de-35', '12ABC34501DE35'],
    [' 11.222.333/0001-81 ', '11222333000181'],
  ])('%s is stored as %s', (value, stored) => {
    expect(normaliseBillingDocument({ value })).toBe(stored);
  });
});

describe('a CPF', () => {
  it.each([
    ['52998224725', 'a known valid CPF'],
    ['52998200206', 'a first remainder of 1, giving 0'],
    ['52998200702', 'a first remainder of 0, giving 0'],
    ['52998200460', 'a second remainder of 1, giving 0'],
    ['52998200540', 'a second remainder of 0, giving 0'],
  ])('%s is accepted (%s)', (document) => {
    expect(isValidBillingDocument({ type: 'cpf', document })).toBe(true);
  });

  it.each([
    ['52998224735', 'the first check digit one off'],
    ['52998224726', 'the second check digit one off'],
    ['52998200216', 'a remainder of 1 read as 11 − 1'],
    ['5299822472', 'ten digits'],
    ['529982247250', 'twelve digits'],
    ['5299822472A', 'a letter'],
    ['11111111111', 'one repeated digit, though its check digits fit'],
    ['00000000000', 'only zeros, though its check digits fit'],
  ])('%s is refused (%s)', (document) => {
    expect(isValidBillingDocument({ type: 'cpf', document })).toBe(false);
  });
});

describe('a CNPJ', () => {
  it.each([
    ['12ABC34501DE35', "the Receita Federal's alphanumeric example"],
    ['11222333000181', 'a numeric CNPJ'],
    ['11222333000505', 'a first remainder of 0, giving 0'],
    ['11222333000009', 'a first remainder of 1, giving 0'],
    ['11222333001900', 'a second remainder of 0, giving 0'],
    ['11222333001820', 'a second remainder of 1, giving 0'],
    ['12ABC34501AF09', 'letters and a first remainder of 1'],
    ['12ABC34501AE10', 'letters and a second remainder of 1'],
  ])('%s is accepted (%s)', (document) => {
    expect(isValidBillingDocument({ type: 'cnpj', document })).toBe(true);
  });

  it.each([
    ['12ABC34501DE45', 'the first check digit one off'],
    ['12ABC34501DE36', 'the second check digit one off'],
    ['11222333000191', 'a numeric first check digit one off'],
    ['11222333000182', 'a numeric second check digit one off'],
    ['11222333000019', 'a remainder of 1 read as 11 − 1'],
    ['12ABC34501DE3A', 'a letter in a check digit'],
    ['12ABC34501DE3', 'thirteen characters'],
    ['12ABC34501DE355', 'fifteen characters'],
    ['12ABC34501D*35', 'a character outside 0–9 and A–Z'],
    ['12abc34501de35', 'lowercase, not normalised'],
    ['00000000000000', 'only zeros, though its check digits fit'],
    ['77777777777777', 'one repeated digit'],
  ])('%s is refused (%s)', (document) => {
    expect(isValidBillingDocument({ type: 'cnpj', document })).toBe(false);
  });

  it('a CPF is not a CNPJ, nor a CNPJ a CPF', () => {
    expect(
      isValidBillingDocument({ type: 'cnpj', document: '52998224725' }),
    ).toBe(false);
    expect(
      isValidBillingDocument({ type: 'cpf', document: '11222333000181' }),
    ).toBe(false);
  });
});
