import type { GetBillPayment200 } from '@/infrastructure/api/churchAPI.schemas';

export interface PayWaysProps {
  payment: GetBillPayment200;
  /** The day a boleto must be confirmed by, while the Lock is still ahead. */
  lockOn: string | null;
}

export interface BoletoWayProps {
  boleto: NonNullable<GetBillPayment200['boleto']>;
  lockOn: string | null;
}

export interface CardWayProps {
  pageUrl: string;
  provider: GetBillPayment200['provider'];
}
