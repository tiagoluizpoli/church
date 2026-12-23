import type { QueryKey } from '@tanstack/react-query';
import {
  BILL_PAYMENT_KEY,
  BILLING_KEY,
  BILLING_PROFILE_KEY,
  BILLS_KEY,
  NEXT_BILL_KEY,
} from '@/features/billing/billing-queries';

/** Faturamento's reads, which only the Owner and Finance may hold. */
export const billingAccessReads: readonly QueryKey[] = [
  BILLING_PROFILE_KEY,
  NEXT_BILL_KEY,
  BILLING_KEY,
  BILLS_KEY,
  BILL_PAYMENT_KEY,
];
