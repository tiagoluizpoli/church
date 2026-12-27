import type { PreviewNextBillBody } from '@/infrastructure/api/churchAPI.schemas';

export interface UseNextBillInput {
  changes: PreviewNextBillBody['changes'];
  /** Only for who may see the Church's bills. */
  enabled: boolean;
}

export interface NextBillQueryInput {
  churchId: string | undefined;
  changes: PreviewNextBillBody['changes'];
}

/** Centavos by Module, as the preview's pro-rated lines give them. */
export type ProRatedAmounts = Partial<Record<string, number>>;

export interface UseBillPaymentInput {
  billId: string;
}

export interface UseBillStatusInput {
  billId: string;
}

export interface UseBillingInput {
  /** False reads nothing; read by default. */
  enabled?: boolean;
}
