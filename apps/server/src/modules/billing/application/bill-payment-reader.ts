import { compareCalendarDays, now, today } from '@lunalabs/time';
import type { IBillCharger } from '../domain/contracts/application/bill-charger';
import type {
  BillPaymentOutcome,
  BillPaymentReaderDependencies,
  BillReceiptOutcome,
  IBillPaymentReader,
  InstructionsOfInput,
  ReadBillPaymentInput,
} from '../domain/contracts/application/bill-payment-reader';
import type { IPaymentApplier } from '../domain/contracts/application/payment-applier';
import type { ChargeRepository } from '../domain/contracts/infrastructure/charge.repository';
import type {
  PaymentInstructions,
  PaymentProvider,
} from '../domain/contracts/infrastructure/payment-provider';
import { PaymentProviderError } from '../domain/errors/payment-provider-error';

const NOT_PAYABLE: BillPaymentOutcome = { kind: 'not-payable' };
const NO_RECEIPT: BillReceiptOutcome = { kind: 'not-available' };

/**
 * Pagar agora (spec #1551 section 12): a Church's own Bill's payment
 * instructions. A Bill of another Church, or with no Church, is not found.
 * The provider gives the boleto's last day; the Pix QR lasts as long (12
 * months after the due day), so once that day has passed the charge is
 * replaced by a new one due today, under the one-payable-charge rule (Q10).
 * A Pix-only charge has no boleto and is never replaced here: opening Pagar
 * agora must not switch this month's Pix Automático payment off.
 */
export class BillPaymentReader implements IBillPaymentReader {
  private readonly paymentProvider: PaymentProvider;
  private readonly chargeRepository: ChargeRepository;
  private readonly billCharger: IBillCharger;
  private readonly paymentApplier: IPaymentApplier;

  constructor({
    paymentProvider,
    chargeRepository,
    billCharger,
    paymentApplier,
  }: BillPaymentReaderDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.billCharger = billCharger;
    this.paymentApplier = paymentApplier;
  }

  async read({
    churchId,
    billId,
  }: ReadBillPaymentInput): Promise<BillPaymentOutcome> {
    const repository = this.chargeRepository;
    const bill = await repository.findChurchBill({ churchId, billId });
    if (!bill) return { kind: 'not-found' };
    if (bill.status !== 'unpaid') return NOT_PAYABLE;
    let charge = await repository.findPayableCharge({ billId });
    if (!charge) return NOT_PAYABLE;
    let instructions = await this.instructionsOf(charge);
    if (!instructions) return NOT_PAYABLE;
    const day = today({ instant: now(), timeZone: bill.timeZone });
    const validUntil = instructions.boleto?.validUntil ?? null;
    const isPastValidity =
      validUntil !== null &&
      compareCalendarDays({ left: validUntil, right: day }) < 0;
    if (isPastValidity) {
      const replaced = await this.billCharger.replaceCharge({ charge });
      if (replaced === 'not-payable') return NOT_PAYABLE;
      charge = await repository.findPayableCharge({ billId });
      if (!charge) return NOT_PAYABLE;
      instructions = await this.instructionsOf(charge);
      if (!instructions) return NOT_PAYABLE;
    }
    const { totalCentavos } = bill;
    const { provider } = charge;
    return { kind: 'ready', billId, provider, totalCentavos, instructions };
  }

  async openReceipt({
    churchId,
    billId,
  }: ReadBillPaymentInput): Promise<BillReceiptOutcome> {
    const { chargeRepository: repository, paymentProvider: provider } = this;
    const bill = await repository.findChurchBill({ churchId, billId });
    if (!bill) return { kind: 'not-found' };
    if (bill.status !== 'paid') return NO_RECEIPT;
    const charge = await repository.findPaidCharge({ billId });
    if (charge?.provider !== provider.provider) return NO_RECEIPT;
    const read = await provider.getCharge({ chargeId: charge.reference });
    if (!read?.receiptUrl) return NO_RECEIPT;
    return { kind: 'ready', receiptUrl: read.receiptUrl };
  }

  /** Null when the charge stopped being payable: its state is applied first. */
  private async instructionsOf({
    reference: chargeId,
  }: InstructionsOfInput): Promise<PaymentInstructions | null> {
    const provider = this.paymentProvider;
    try {
      return await provider.getPaymentInstructions({ chargeId });
    } catch (error) {
      const notPayable =
        error instanceof PaymentProviderError &&
        error.refusal === 'not-payable';
      if (!notPayable) throw error;
      const readAt = now();
      const read = await provider.getCharge({ chargeId });
      if (read) await this.paymentApplier.apply({ charge: read, readAt });
      return null;
    }
  }
}
