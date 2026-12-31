import { describe, expect, it } from 'vitest';
import {
  formatCentavos,
  formatListPrice,
  formatMemberCount,
  memberRangeText,
  sumPrices,
} from '@/billing-wording';

/** `Intl` puts a no-break space after the currency in pt-BR. */
const NBSP = ' ';

const wording = {
  first: ({ upTo }: { upTo: string }) => `first ${upTo}`,
  between: ({ from, upTo }: { from: string; upTo: string }) =>
    `between ${from} ${upTo}`,
  last: ({ above }: { above: string }) => `last ${above}`,
};

describe('formatListPrice', () => {
  it.each([
    ['pt-BR', 99, `R$${NBSP}99`],
    ['pt-BR', 1250, `R$${NBSP}1.250`],
    ['pt-BR', 0, `R$${NBSP}0`],
    ['en', 99, 'R$99'],
    ['en', 1250, 'R$1,250'],
    ['en', 0, 'R$0'],
  ])('words whole reais in %s: %d', (locale, priceReais, text) => {
    expect(formatListPrice({ priceReais, locale })).toBe(text);
  });
});

describe('formatCentavos', () => {
  it.each([
    ['pt-BR', 9900, `R$${NBSP}99,00`],
    ['pt-BR', 123_456, `R$${NBSP}1.234,56`],
    ['pt-BR', 5, `R$${NBSP}0,05`],
    ['en', 9900, 'R$99.00'],
    ['en', 123_456, 'R$1,234.56'],
    ['en', 5, 'R$0.05'],
  ])('words an amount to the centavo in %s: %d', (locale, centavos, text) => {
    expect(formatCentavos({ centavos, locale })).toBe(text);
  });
});

describe('formatMemberCount', () => {
  it.each([
    ['pt-BR', '1.500'],
    ['en', '1,500'],
  ])('groups thousands in %s', (locale, text) => {
    expect(formatMemberCount({ count: 1500, locale })).toBe(text);
  });
});

describe('memberRangeText', () => {
  it.each([
    ['pt-BR', { from: 0, upTo: 50 }, 'first 50'],
    ['pt-BR', { from: 501, upTo: 1500 }, 'between 501 1.500'],
    ['pt-BR', { from: 1501, upTo: null }, 'last 1.500'],
    ['en', { from: 0, upTo: 50 }, 'first 50'],
    ['en', { from: 501, upTo: 1500 }, 'between 501 1,500'],
    ['en', { from: 1501, upTo: null }, 'last 1,500'],
  ])('picks the text in %s for %o', (locale, range, text) => {
    expect(memberRangeText({ range, locale, wording })).toBe(text);
  });
});

describe('sumPrices', () => {
  it('adds whole reais, a Module with no price as nothing', () => {
    expect(sumPrices({ pricesReais: [99, null, 50] })).toBe(149);
    expect(sumPrices({ pricesReais: [null] })).toBe(0);
    expect(sumPrices({ pricesReais: [] })).toBe(0);
  });
});
