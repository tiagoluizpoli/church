import { compareCalendarDays, now, today } from '@lunalabs/time';
import type {
  BillChargerDependencies,
  CancelAtProviderInput,
  CancelChargeOfInput,
  CancelUnowedChargeInput,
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
    // while the provider answered (#1554 rule 3), or charged by another
    // request (Pagar agora twice), whose charge it keeps.
    const kept = await this.unitOfWork.run(async (tx) => {
      const locked = await repository.lockBill({ billId, tx });
      const payable = await repository.findPayableCharge({ billId, tx });
      if (payable && payable.reference !== created.chargeId) return null;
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
    if (!kept) {
      if (created.state.status === 'payable') {
        await this.cancelAtProvider({ chargeId: created.chargeId });
      } else {
        await this.paymentApplier.apply({ charge: created });
      }
      return;
    }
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
    // Charged only while still chargeable: another request may have
    // charged it since, or it was paid or waived.
    const bill = cancelled
      ? await this.chargeRepository.findChargeableBill({
          billId: charge.billId,
          minimumChargeCents: this.paymentProvider.minimumChargeCents(),
        })
      : null;
    // Past our due day, the later of today and it is today.
    if (bill) await this.chargeBill({ bill });
    // Whoever charged it, the Bill's payable charge is the answer.
    const replaced = await this.chargeRepository.findPayableCharge({
      billId: charge.billId,
    });
    return replaced ? 'replaced' : 'not-payable';
  }

  async cancelUnowedCharge({ charge }: CancelUnowedChargeInput): Promise<void> {
    const repository = this.chargeRepository;
    const { billId } = charge;
    const unowed = await this.unitOfWork.run(async (tx) => {
      const locked = await repository.lockBill({ billId, tx });
      const payable = await repository.findPayableCharge({ billId, tx });
      if (payable?.id !== charge.id) return false;
      return locked?.status !== 'unpaid' || locked.churchId === null;
    });
    if (unowed) await this.cancelChargeOf({ charge });
  }

  /**
   * Cancels the charge at the provider and keeps it cancelled once the cancel
   * is confirmed: true. "Already paid" goes through the apply step: false.
   */
  private async cancelChargeOf({
    charge,
  }: CancelChargeOfInput): Promise<boolean> {
    const cancelled = await this.cancelAtProvider({
      chargeId: charge.reference,
    });
    if (!cancelled) return false;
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

  /**
   * Cancels a charge at the provider. "Already paid" reads the charge again
   * and applies its state (it may have been refunded since): false.
   */
  private async cancelAtProvider({
    chargeId,
  }: CancelAtProviderInput): Promise<boolean> {
    const provider = this.paymentProvider;
    const result = await provider.cancelCharge({ chargeId });
    if (result.outcome !== 'already-paid') return true;
    const read = await provider.getCharge({ chargeId });
    if (read) await this.paymentApplier.apply({ charge: read });
    return false;
  }
}
