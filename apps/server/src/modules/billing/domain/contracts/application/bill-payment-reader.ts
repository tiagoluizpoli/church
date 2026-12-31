import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentInstructions,
  PaymentProvider,
  PaymentProviderName,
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

export type BillReceiptOutcome =
  | {
      kind: 'ready';
      /** The provider's receipt, read now. Never stored and never logged. */
      receiptUrl: string;
    }
  | { kind: 'not-found' }
  /** The Bill isn't paid, or its provider has no receipt of it. */
  | { kind: 'not-available' };

export interface BillPaymentReady {
  kind: 'ready';
  billId: string;
  provider: PaymentProviderName;
  totalCentavos: number;
  instructions: PaymentInstructions;
}

/**
 * Pagar agora (spec #1551 section 12, `getBillPayment`): the payment
 * instructions of a Church's Bill's payable charge. Once its boleto and Pix
 * QR have run out, the charge is replaced by one due today (Q10). Once paid,
 * the provider's receipt (comprovante) of it.
 */
export interface IBillPaymentReader {
  read(input: ReadBillPaymentInput): Promise<BillPaymentOutcome>;
  /** Asks the provider for a fresh link. */
  openReceipt(input: ReadBillPaymentInput): Promise<BillReceiptOutcome>;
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
