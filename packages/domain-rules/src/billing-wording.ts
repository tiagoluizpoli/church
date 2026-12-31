/**
 * How Billing words its money and Member Ranges, the same in the emails
 * (server) and on the screens (browser). The locale and the localized words
 * come in as inputs, so the rules stay free of i18n.
 */

const BRL = { style: 'currency', currency: 'BRL' } as const;
const REAIS_TO_CENTAVOS = 100;

export interface ListPriceInput {
  /** Whole reais, tax included. */
  priceReais: number;
  locale: string;
}

/** A list price, with no centavos: `R$ 99`. */
export function formatListPrice({
  priceReais,
  locale,
}: ListPriceInput): string {
  const format = new Intl.NumberFormat(locale, {
    ...BRL,
    maximumFractionDigits: 0,
  });
  return format.format(priceReais);
}

export interface CentavosInput {
  centavos: number;
  locale: string;
}

/** An amount of the Church's money, to the centavo: `R$ 99,00`. */
export function formatCentavos({ centavos, locale }: CentavosInput): string {
  const format = new Intl.NumberFormat(locale, BRL);
  return format.format(centavos / REAIS_TO_CENTAVOS);
}

export interface MemberCountInput {
  count: number;
  locale: string;
}

/** A count of members: `1.500`. */
export function formatMemberCount({ count, locale }: MemberCountInput): string {
  return new Intl.NumberFormat(locale).format(count);
}

/** A Member Range by the members it holds; `upTo` null for the last one. */
export interface MemberRangeBounds {
  from: number;
  upTo: number | null;
}

export interface FirstRangeWords {
  upTo: string;
}

export interface MiddleRangeWords {
  from: string;
  upTo: string;
}

export interface LastRangeWords {
  above: string;
}

export interface MemberRangeWording {
  /** "faixa até 150 membros". */
  first: (words: FirstRangeWords) => string;
  /** "faixa de 151 a 500 membros". */
  between: (words: MiddleRangeWords) => string;
  /** "faixa acima de 5.000 membros". */
  last: (words: LastRangeWords) => string;
}

export interface MemberRangeTextInput {
  range: MemberRangeBounds;
  locale: string;
  wording: MemberRangeWording;
}

/** A Member Range in words: the first, the last, or one between. */
export function memberRangeText({
  range: { from, upTo },
  locale,
  wording,
}: MemberRangeTextInput): string {
  const format = (count: number) => formatMemberCount({ count, locale });
  if (upTo === null) return wording.last({ above: format(from - 1) });
  return from === 0
    ? wording.first({ upTo: format(upTo) })
    : wording.between({ from: format(from), upTo: format(upTo) });
}

export interface SumPricesInput {
  /** Whole reais; null for a Module with no price in effect. */
  pricesReais: readonly (number | null)[];
}

/** The sum of the prices in effect, in whole reais. */
export function sumPrices({ pricesReais }: SumPricesInput): number {
  return pricesReais.reduce<number>((sum, price) => sum + (price ?? 0), 0);
}
