import type { AppConfig } from '@church/app-config';
import { addCalendarMonths, firstOfMonth, now, today } from '@lunalabs/time';
import type { BillingNotificationRequestSchemas } from '../domain/billing-notification-kinds';
import type { IBillCharger } from '../domain/contracts/application/bill-charger';
import type { IPaymentApplier } from '../domain/contracts/application/payment-applier';
import type {
  CancelPixAutomaticInput,
  CancelPixAutomaticOutcome,
  EndAuthorizationInput,
  IPixAutomaticManager,
  PixAutomaticManagerDependencies,
  RefreshAuthorizationInput,
  StartPixAutomaticInput,
  StartPixAutomaticOutcome,
} from '../domain/contracts/application/pix-automatic-manager';
import type { BillingAudienceRepository } from '../domain/contracts/infrastructure/billing-audience.repository';
import type {
  PaymentProvider,
  ProviderCustomerReference,
} from '../domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '../domain/contracts/infrastructure/pix-automatic.repository';
import {
  BILL_TAG,
  BillPaymentAnomalyError,
  CHARGE_TAG,
} from '../domain/errors/bill-payment-anomaly-error';
import { chargeAdoptionAnomalyOf } from '../domain/services/payment/charge-adoption';
import { authorizationStoppedWorking } from '../domain/services/payment/pix-automatic-state';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * How an ended authorization's notice names why it stopped. Our own
 * `cancelled` is never told: it reads as revoked only to keep the map whole.
 */
const STOP_REASONS = {
  cancelled: 'revoked',
  revoked: 'revoked',
  expired: 'expired',
  refused: 'refused',
} as const;

/**
 * Pix Automático's "Pagar e ativar", its cancel, and an authorization's end
 * (spec #1551 section 8). The authorization is ours only once its first
 * payment is stored: both under the Bill's lock, in one transaction. Its QR
 * code is answered only when that first payment is the Bill's own.
 */
export class PixAutomaticManager implements IPixAutomaticManager {
  private readonly paymentProvider: PaymentProvider;
  private readonly chargeRepository: PixAutomaticManagerDependencies['chargeRepository'];
  private readonly pixAutomaticRepository: PixAutomaticRepository;
  private readonly billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  private readonly billCharger: IBillCharger;
  private readonly paymentApplier: IPaymentApplier;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly unitOfWork: UnitOfWork;
  private readonly errorReporter: ErrorReporter;
  private readonly policy: Pick<AppConfig['billing'], 'pixAutomaticEnabled'>;

  constructor({
    paymentProvider,
    chargeRepository,
    pixAutomaticRepository,
    billingAudienceRepository,
    billCharger,
    paymentApplier,
    notifications,
    unitOfWork,
    errorReporter,
    policy,
  }: PixAutomaticManagerDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.pixAutomaticRepository = pixAutomaticRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.billCharger = billCharger;
    this.paymentApplier = paymentApplier;
    this.notifications = notifications;
    this.unitOfWork = unitOfWork;
    this.errorReporter = errorReporter;
    this.policy = policy;
  }

  async start({
    churchId,
  }: StartPixAutomaticInput): Promise<StartPixAutomaticOutcome> {
    if (!this.policy.pixAutomaticEnabled) return { kind: 'off' };
    const provider = this.paymentProvider;
    const charges = this.chargeRepository;
    const live = await this.pixAutomaticRepository.findLiveAuthorization({
      churchId,
      provider: provider.provider,
    });
    if (live?.state === 'active') return { kind: 'active' };
    const unpaid = await this.pixAutomaticRepository.findUnpaidBill({
      churchId,
    });
    if (!unpaid) return { kind: 'not-payable' };
    const { billId, totalCentavos, timeZone } = unpaid;
    const payable = await charges.findPayableCharge({ billId });
    // Asked again while pending: its first payment is the Bill's charge.
    const resumed =
      live !== null &&
      payable?.kind === 'pix-automatic' &&
      payable.authorizationId === live.id;
    if (live && !resumed) {
      // Pending for another Bill (or one no longer payable): the provider
      // would answer it again for this contract. It ends untold, and its
      // own Bill goes back to an ordinary charge.
      await provider.cancelAuthorization({ authorizationId: live.reference });
      await this.endAuthorization({
        authorization: live,
        state: 'cancelled',
        tell: false,
      });
    }
    let customer: ProviderCustomerReference | null;
    if (resumed) {
      customer = await charges.findCustomer({
        churchId,
        provider: provider.provider,
      });
    } else {
      // One payable charge per Bill: the ordinary one goes first, confirmed.
      const isCancelled =
        !payable || (await this.billCharger.cancelCharge({ charge: payable }));
      if (!isCancelled) return { kind: 'not-payable' };
      const bill = await charges.findChargeableBill({
        billId,
        minimumChargeCents: provider.minimumChargeCents(),
      });
      customer = bill ? await this.billCharger.ensureCustomer({ bill }) : null;
    }
    if (!customer) return { kind: 'not-payable' };
    const day = today({ instant: now(), timeZone });
    const readAt = now();
    const created = await provider.createAuthorization({
      customer,
      contractId: churchId.replaceAll('-', ''),
      reference: billId,
      amountCents: totalCentavos,
      startDay: addCalendarMonths({ day: firstOfMonth({ day }), months: 1 }),
    });
    const { authorization, firstCharge } = created;
    // Never another Bill's QR code, nor one that can't be paid.
    const isOwnFirstPayment =
      firstCharge.reference === billId &&
      firstCharge.state.status !== 'cancelled';
    // Checked again under the Bill's lock: it may have been paid, waived or
    // charged by another request while the provider answered. Kept only as
    // the customer's we hold, for the Bill's total, as any charge we adopt.
    const kept = await this.unitOfWork.run(async (tx) => {
      if (!isOwnFirstPayment) return 'not-kept' as const;
      const locked = await charges.lockBill({ billId, tx });
      if (locked?.status !== 'unpaid' || locked.churchId === null) {
        return 'not-kept' as const;
      }
      const anomaly = chargeAdoptionAnomalyOf({
        churchId: locked.churchId,
        ourCustomer: customer,
        totalCentavos: locked.totalCentavos,
        customer: firstCharge.customer,
        amountCents: firstCharge.amountCents,
      });
      if (anomaly) {
        this.errorReporter.report({
          error: new BillPaymentAnomalyError({
            anomaly,
            billId,
            chargeReference: firstCharge.chargeId,
          }),
          churchId,
          tags: { [BILL_TAG]: billId, [CHARGE_TAG]: firstCharge.chargeId },
        });
        return 'reported' as const;
      }
      const other = await charges.findPayableCharge({ billId, tx });
      if (other && other.reference !== firstCharge.chargeId) {
        return 'not-kept' as const;
      }
      const stored = await this.pixAutomaticRepository.saveAuthorization({
        churchId,
        provider: provider.provider,
        reference: authorization.authorizationId,
        state: authorization.status,
        createdAt: now(),
        tx,
      });
      await charges.saveCharge({
        billId,
        provider: provider.provider,
        reference: firstCharge.chargeId,
        state: firstCharge.state.status,
        createdAt: now(),
        readAt,
        kind: 'pix-automatic',
        authorizationId: stored.id,
        tx,
      });
      // `billing.create-charges` may have stored it as ordinary in between:
      // the provider's create by the Bill's reference answers this charge.
      await this.pixAutomaticRepository.linkCharge({
        provider: provider.provider,
        reference: firstCharge.chargeId,
        authorizationId: stored.id,
        tx,
      });
      return 'stored' as const;
    });
    if (kept !== 'stored') {
      await provider.cancelAuthorization({
        authorizationId: authorization.authorizationId,
      });
      // Another Bill's charge is that Bill's to settle, and one reported is
      // the operator's to look at: left as it is.
      if (firstCharge.reference !== billId || kept === 'reported') {
        return { kind: 'not-payable' };
      }
      await this.paymentApplier.cancel({ reference: firstCharge.chargeId });
      return { kind: 'not-payable' };
    }
    await this.paymentApplier.apply({ charge: firstCharge, readAt });
    return {
      kind: 'awaiting-payment',
      billId,
      totalCentavos,
      pix: created.pix,
    };
  }

  async cancel({
    churchId,
  }: CancelPixAutomaticInput): Promise<CancelPixAutomaticOutcome> {
    if (!this.policy.pixAutomaticEnabled) return 'off';
    const provider = this.paymentProvider;
    const live = await this.pixAutomaticRepository.findLiveAuthorization({
      churchId,
      provider: provider.provider,
    });
    if (!live) return 'none';
    await provider.cancelAuthorization({ authorizationId: live.reference });
    await this.endAuthorization({
      authorization: live,
      state: 'cancelled',
      tell: false,
    });
    return 'cancelled';
  }

  async refreshAuthorization({
    reference,
  }: RefreshAuthorizationInput): Promise<void> {
    const provider = this.paymentProvider;
    const stored = await this.pixAutomaticRepository.findAuthorization({
      provider: provider.provider,
      reference,
    });
    // One we never stored names no Church of ours.
    if (!stored) return;
    const read = await provider.getAuthorization({
      authorizationId: reference,
    });
    if (!read || read.status === 'pending') return;
    if (read.status === 'active') {
      await this.unitOfWork.run(async (tx) => {
        await this.pixAutomaticRepository.setAuthorizationState({
          authorizationId: stored.id,
          state: 'active',
          at: now(),
          tx,
        });
      });
      return;
    }
    // The provider's cancel of one we still hold live is the payer's, at
    // the bank: ours were stored `cancelled` already and stay as they ended.
    await this.endAuthorization({
      authorization: stored,
      state: read.status === 'cancelled' ? 'revoked' : read.status,
      tell: true,
    });
  }

  /**
   * Ends ours, then gives each charge that went through it an ordinary one.
   * The Owner and Finance are told in the same transaction, the first time,
   * only for one that stopped working (`authorizationStoppedWorking`, the
   * rule Faturamento shows too): a QR code nobody paid is not news. Safe to
   * run again: an ended authorization stays as it ended.
   */
  private async endAuthorization({
    authorization,
    state,
    tell,
  }: EndAuthorizationInput): Promise<void> {
    const { churchId } = authorization;
    await this.unitOfWork.run(async (tx) => {
      const endedFrom = await this.pixAutomaticRepository.setAuthorizationState(
        {
          authorizationId: authorization.id,
          state,
          at: now(),
          tx,
        },
      );
      const isNews = authorizationStoppedWorking({
        state,
        wasActive: endedFrom === 'active',
      });
      if (endedFrom === null || !tell || !isNews) return;
      const contacts = await this.billingAudienceRepository.listBillingContacts(
        { churchId, tx },
      );
      await this.notifications.enqueue({
        tx,
        kind: 'payment_method_stopped',
        to: contacts.map((userId) => ({ userId, churchId })),
        data: { method: 'pix-automatic', reason: STOP_REASONS[state] },
      });
    });
    const charges =
      await this.pixAutomaticRepository.listPayableChargesOfAuthorization({
        authorizationId: authorization.id,
      });
    for (const charge of charges) {
      await this.billCharger.replaceCharge({ charge });
    }
  }
}
