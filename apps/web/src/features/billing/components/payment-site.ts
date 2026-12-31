import { m } from '@church/i18n/messages';
import type { GetBillPayment200 } from '@/infrastructure/api/churchAPI.schemas';

/** The payment company as it follows "no site" ("do Asaas"); null for the test one, which has no name to give. */
export const PAYMENT_SITE: Record<
  GetBillPayment200['provider'],
  (() => string) | null
> = {
  asaas: m.billing_pay_site_asaas,
  fake: null,
};
