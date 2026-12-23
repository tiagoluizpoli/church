import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentInstructions,
  PaymentProvider,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

export interface ReadBillPaymentInput {
  churchId: ChurchId;
  billId: string;
}

export type BillPaymentOutcome =
  | BillPaymentReady
  | { kind: 'not-found' }
  | { kind: 'not-payable' };

export interface BillPaymentReady {
  kind: 'ready';
  billId: string;
  totalCentavos: number;
  instructions: PaymentInstructions;
}

/**
 * Pagar agora (spec #1551 section 12, `getBillPayment`): the payment
 * instructions of a Church's Bill's payable charge. Once its boleto and Pix
 * QR have run out, the charge is replaced by one due today (Q10).
 */
export interface IBillPaymentReader {
  read(input: ReadBillPaymentInput): Promise<BillPaymentOutcome>;
}

export interface BillPaymentReaderDependencies {
  paymentProvider: PaymentProvider;
  chargeRepository: ChargeRepository;
  billCharger: IBillCharger;
  paymentApplier: IPaymentApplier;
}

export interface InstructionsOfInput {
  /** The provider's id for the charge. */
  reference: string;
}
