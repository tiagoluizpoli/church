import type {
  PreviewNextBill200,
  PreviewNextBillBody,
} from '@/infrastructure/api/churchAPI.schemas';

export interface UseNextBillInput {
  changes: PreviewNextBillBody['changes'];
  /** Only for who may see the Church's bills. */
  enabled: boolean;
  /** The page has just read it: mounting doesn't read it again. */
  onlyWatches?: boolean;
}

export interface NextBillQueryInput {
  churchId: string | undefined;
  changes: PreviewNextBillBody['changes'];
}

export interface UseChangedBillInput {
  /** The Module switch asked about; none before the first. */
  change: PreviewNextBillBody['changes'][number] | undefined;
  /** Only for who may see the Church's bills, while the change is asked. */
  enabled: boolean;
}

/** The next Bill with the asked change beside the one without it, once the Bills as they are now are read too. */
export interface ChangedBill {
  /** Ready only with both answers just read, for this very change. */
  status: 'loading' | 'failed' | 'ready';
  before: PreviewNextBill200 | undefined;
  after: PreviewNextBill200 | undefined;
  /** What the rest of this month costs for the Module, in centavos. */
  proRatedCentavos: number | undefined;
  retry: () => void;
}

export interface UseBillPaymentInput {
  billId: string;
}

export interface BillPaymentQueryInput extends UseBillPaymentInput {
  churchId: string | undefined;
}

export interface UseBillStatusInput {
  billId: string;
}

export interface UseBillingInput {
  /** False reads nothing; read by default. */
  enabled?: boolean;
}

export interface UseBillingProfileInput extends UseBillingInput {
  /** The page has just read it: mounting doesn't read it again. */
  onlyWatches?: boolean;
}
