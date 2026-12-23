import type { AppConfig } from '@church/app-config';
import { compareCalendarDays, now, today } from '@lunalabs/time';
import type {
  BillChargerDependencies,
  CancelAtProviderInput,
  CancelChargeOfInput,
  CancelUnowedChargeInput,
  ChargeBillInput,
  ChargeRoute,
  ChargeRouteInput,
  EnsureCustomerInput,
  IBillCharger,
  ReplaceChargeInput,
  ReplaceChargeOutcome,
} from '../domain/contracts/application/bill-charger';
import type { IPaymentApplier } from '../domain/contracts/application/payment-applier';
import type { ChargeRepository } from '../domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProvider,
  ProviderCustomerReference,
} from '../domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '../domain/contracts/infrastructure/pix-automatic.repository';
import { addBusinessDays } from '../domain/services/calendar/business-days';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** A Pix Automático charge is created only before this many business days ahead of the due day. */
const PIX_AUTOMATIC_LEAD_BUSINESS_DAYS = 2;

/**
 * Charges Bills at the provider (spec #1551 section 6), one payable charge
 * per Bill at a time. A create is idempotent by the Bill's reference at the
 * provider, so a charge our side lost is answered again and kept, and a paid
 * one is applied. Provider calls never run inside a transaction.
 */
export class BillCharger implements IBillCharger {
  private readonly paymentProvider: PaymentProvider;
  private readonly chargeRepository: ChargeRepository;
  private readonly pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'findLiveAuthorization' | 'hasCancelledPixAutomaticCharge'
  >;
  private readonly paymentApplier: IPaymentApplier;
  private readonly unitOfWork: UnitOfWork;
  private readonly policy: Pick<AppConfig['billing'], 'pixAutomaticEnabled'>;

  constructor({
    paymentProvider,
    chargeRepository,
    pixAutomaticRepository,
    paymentApplier,
    unitOfWork,
    policy,
  }: BillChargerDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.pixAutomaticRepository = pixAutomaticRepository;
    this.paymentApplier = paymentApplier;
    this.unitOfWork = unitOfWork;
    this.policy = policy;
  }

  async chargeBill({ bill }: ChargeBillInput): Promise<void> {
    const provider = this.paymentProvider;
    const repository = this.chargeRepository;
    const { billId, timeZone, dueOn } = bill;
    // One payable charge per Bill: an old one is cancelled first, never beside it.
    if (await repository.findPayableCharge({ billId })) return;
    const customer = await this.ensureCustomer({ bill });
    const day = today({ instant: now(), timeZone });
    const route = await this.routeOf({ bill, day });
    const lateDueDay = compareCalendarDays({ left: day, right: dueOn }) > 0;
    const created = await provider.createCharge({
      customer,
      reference: billId,
      amountCents: bill.totalCentavos,
      // The payer's bank settles a Pix Automático charge on our due day.
      dueDay: lateDueDay && route.kind === 'ordinary' ? day : dueOn,
      ...(route.kind === 'pix-automatic'
        ? { authorizationId: route.reference }
        : {}),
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
        kind: route.kind,
        ...(route.kind === 'pix-automatic'
          ? { authorizationId: route.authorizationId }
          : {}),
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
      await this.cancelCharge({ charge: stored });
      return;
    }
    await this.paymentApplier.apply({ charge: created });
  }

  async ensureCustomer({
    bill,
  }: EnsureCustomerInput): Promise<ProviderCustomerReference> {
    const provider = this.paymentProvider;
    const repository = this.chargeRepository;
    const { churchId, payer } = bill;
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
    return customer;
  }

  /**
   * Through the Church's active authorization while the setting is on, the
   * Bill never fell back from Pix Automático, and the payer's bank still has
   * its two business days to schedule it; otherwise ordinary.
   */
  private async routeOf({ bill, day }: ChargeRouteInput): Promise<ChargeRoute> {
    const ordinary: ChargeRoute = { kind: 'ordinary' };
    if (!this.policy.pixAutomaticEnabled) return ordinary;
    const repository = this.pixAutomaticRepository;
    const authorization = await repository.findLiveAuthorization({
      churchId: bill.churchId,
      provider: this.paymentProvider.provider,
    });
    if (authorization?.state !== 'active') return ordinary;
    const lastDay = addBusinessDays({
      day: bill.dueOn,
      count: -PIX_AUTOMATIC_LEAD_BUSINESS_DAYS,
    });
    if (compareCalendarDays({ left: day, right: lastDay }) >= 0) {
      return ordinary;
    }
    const fellBack = await repository.hasCancelledPixAutomaticCharge({
      billId: bill.billId,
    });
    if (fellBack) return ordinary;
    return {
      kind: 'pix-automatic',
      authorizationId: authorization.id,
      reference: authorization.reference,
    };
  }

  async replaceCharge({
    charge,
  }: ReplaceChargeInput): Promise<ReplaceChargeOutcome> {
    const cancelled = await this.cancelCharge({ charge });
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
    if (unowed) await this.cancelCharge({ charge });
  }

  async cancelCharge({ charge }: CancelChargeOfInput): Promise<boolean> {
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
