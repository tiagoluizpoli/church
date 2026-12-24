import {
  type CentavosInput,
  formatCentavos as formatCentavosIn,
} from '@church/domain-rules/billing-wording';
import { getLocale } from '@church/i18n/runtime';

/** An amount of the Church's money, to the centavo. */
export const formatCentavos = ({ centavos }: Pick<CentavosInput, 'centavos'>) =>
  formatCentavosIn({ centavos, locale: getLocale() });
