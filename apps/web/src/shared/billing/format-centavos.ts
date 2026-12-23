import { getLocale } from '@church/i18n/runtime';

/** An amount of the Church's money, to the centavo. */
export function formatCentavos(centavos: number): string {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: 'BRL',
  }).format(centavos / 100);
}
