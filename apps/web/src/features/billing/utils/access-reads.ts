import type { QueryKey } from '@tanstack/react-query';
import {
  BILLING_PROFILE_KEY,
  NEXT_BILL_KEY,
} from '@/features/billing/billing-queries';

/** Faturamento's reads, which only the Owner and Finance may hold. */
export const billingAccessReads: readonly QueryKey[] = [
  BILLING_PROFILE_KEY,
  NEXT_BILL_KEY,
];
