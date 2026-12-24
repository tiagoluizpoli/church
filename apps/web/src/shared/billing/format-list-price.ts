import {
  formatListPrice as formatListPriceIn,
  type ListPriceInput,
} from '@church/domain-rules/billing-wording';
import { getLocale } from '@church/i18n/runtime';

/** A list price: whole reais, tax included. */
export const formatListPrice = ({
  priceReais,
}: Pick<ListPriceInput, 'priceReais'>) =>
  formatListPriceIn({ priceReais, locale: getLocale() });
