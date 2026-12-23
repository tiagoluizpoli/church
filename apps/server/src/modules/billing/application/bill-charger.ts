import { compareCalendarDays, now, today } from '@lunalabs/time';
import type {
  BillChargerDependencies,
  CancelChargeOfInput,
  ChargeBillInput,
  IBillCharger,
  ReplaceChargeInput,
  ReplaceChargeOutcome,
} from '../domain/contracts/application/bill-charger';
import type { IPaymentApplier } from '../domain/contracts/application/payment-applier';
import type { ChargeRepository } from '../domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * Charges Bills at the provider (spec #1551 section 6), one payable charge
 * per Bill at a time. A create is idempotent by the Bill's reference at the
 * provider, so a charge our side lost is answered again and kept, and a paid
 * one is applied. Provider calls never run inside a transaction.
 */
export class BillCharger implements IBillCharger {
  private readonly paymentProvider: PaymentProvider;
  private readonly chargeRepository: ChargeRepository;
  private readonly paymentApplier: IPaymentApplier;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    paymentProvider,
    chargeRepository,
    paymentApplier,
    unitOfWork,
  }: BillChargerDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.paymentApplier = paymentApplier;
    this.unitOfWork = unitOfWork;
  }

  async chargeBill({ bill }: ChargeBillInput): Promise<void> {
    const provider = this.paymentProvider;
    const repository = this.chargeRepository;
    const { billId, churchId, payer, timeZone, dueOn } = bill;
    // One payable charge per Bill: an old one is cancelled first, never beside it.
    if (await repository.findPayableCharge({ billId })) return;
    const known = await repository.findCustomer({
      churchId,
      provider: provider.provider,
    });
    const { customer, noticesCheckedAt } = await provider.ensureCustomer({
      churchId,
      customer: known,
      payer,
    });
    await repository.saveCustomer({
      churchId,
      provider: provider.provider,
      customer,
      noticesCheckedAt,
    });
    const day = today({ instant: now(), timeZone });
    const lateDueDay = compareCalendarDays({ left: day, right: dueOn }) > 0;
    const created = await provider.createCharge({
      customer,
      reference: billId,
      amountCents: bill.totalCentavos,
      dueDay: lateDueDay ? day : dueOn,
    });
    // Checked again under the Bill's lock: it may have been waived or paid
    // while the provider answered (#1554 rule 3).
    const kept = await this.unitOfWork.run(async (tx) => {
      const locked = await repository.lockBill({ billId, tx });
      const stored = await repository.saveCharge({
        billId,
        provider: provider.provider,
        reference: created.chargeId,
        state: created.state.status,
        createdAt: now(),
        tx,
      });
      const owed = locked?.status === 'unpaid' && locked.churchId !== null;
      return { stored, owed };
    });
    const { stored, owed } = kept;
    if (!owed && created.state.status === 'payable') {
      await this.cancelChargeOf({ charge: stored });
      return;
    }
    await this.paymentApplier.apply({ charge: created });
  }

  async replaceCharge({
    charge,
  }: ReplaceChargeInput): Promise<ReplaceChargeOutcome> {
    const cancelled = await this.cancelChargeOf({ charge });
    if (!cancelled) return 'not-payable';
    const bill = await this.chargeRepository.findChargeableBill({
      billId: charge.billId,
      minimumChargeCents: this.paymentProvider.minimumChargeCents(),
    });
    if (!bill) return 'not-payable';
    // Past our due day, the later of today and it is today.
    await this.chargeBill({ bill });
    const replaced = await this.chargeRepository.findPayableCharge({
      billId: charge.billId,
    });
    return replaced ? 'replaced' : 'not-payable';
  }

  /**
   * Cancels the charge at the provider and keeps it cancelled once the cancel
   * is confirmed. "Already paid" reads the charge again and applies its state
   * (it may have been refunded since): false.
   */
  private async cancelChargeOf({
    charge,
  }: CancelChargeOfInput): Promise<boolean> {
    const provider = this.paymentProvider;
    const { reference: chargeId } = charge;
    const result = await provider.cancelCharge({ chargeId });
    if (result.outcome === 'already-paid') {
      const read = await provider.getCharge({ chargeId });
      if (read) await this.paymentApplier.apply({ charge: read });
      return false;
    }
    await this.unitOfWork.run(async (tx) => {
      await this.chargeRepository.setChargeState({
        chargeId: charge.id,
        state: 'cancelled',
        at: now(),
        tx,
      });
    });
    return true;
  }
}
