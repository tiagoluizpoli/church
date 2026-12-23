import type { AppConfig } from '@church/app-config';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProvider,
  PixInstructions,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type {
  PixAutomaticRepository,
  StoredAuthorization,
} from '@/modules/billing/domain/contracts/infrastructure/pix-automatic.repository';
import type { EndedAuthorizationState } from '@/modules/billing/domain/services/payment/pix-automatic-state.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface StartPixAutomaticInput {
  churchId: ChurchId;
}

/**
 * Off while the setting is; active when the Church has an active
 * authorization; not payable with no unpaid Bill to pay first (or one that
 * was paid meanwhile); otherwise its first payment's Pix QR code.
 */
export type StartPixAutomaticOutcome =
  | { kind: 'off' }
  | { kind: 'active' }
  | { kind: 'not-payable' }
  | {
      kind: 'awaiting-payment';
      billId: string;
      totalCentavos: number;
      pix: PixInstructions;
    };

export interface CancelPixAutomaticInput {
  churchId: ChurchId;
}

/** Off while the setting is; none with no pending or active authorization. */
export type CancelPixAutomaticOutcome = 'off' | 'none' | 'cancelled';

export interface RefreshAuthorizationInput {
  /** The provider's id for the authorization. */
  reference: string;
}

/**
 * Pix Automático (spec #1551 section 8), unproven against Asaas until ticket
 * 12 (#1796): "Pagar e ativar", its cancel, and what an authorization's end
 * does to the Church's charges. Provider calls never run inside a
 * transaction.
 */
export interface IPixAutomaticManager {
  /**
   * Creates the authorization with its first payment, the Church's latest
   * unpaid Bill, under the one-payable-charge rule: the Bill's ordinary
   * charge is cancelled, the cancel confirmed, first. Asked again while it is
   * pending, it answers the same QR code.
   */
  start(input: StartPixAutomaticInput): Promise<StartPixAutomaticOutcome>;
  /**
   * Cancels the authorization at the provider, ends ours, and gives each
   * charge that went through it an ordinary one.
   */
  cancel(input: CancelPixAutomaticInput): Promise<CancelPixAutomaticOutcome>;
  /**
   * Reads the authorization again and applies its state. One that was
   * revoked, expired or refused takes the Church back to Pix or boleto each
   * month, and its Owner and Finance are told once.
   */
  refreshAuthorization(input: RefreshAuthorizationInput): Promise<void>;
}

export interface PixAutomaticManagerDependencies {
  paymentProvider: PaymentProvider;
  chargeRepository: Pick<
    ChargeRepository,
    | 'findPayableCharge'
    | 'findChargeableBill'
    | 'findCustomer'
    | 'lockBill'
    | 'saveCharge'
  >;
  pixAutomaticRepository: PixAutomaticRepository;
  billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  billCharger: IBillCharger;
  paymentApplier: IPaymentApplier;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  unitOfWork: UnitOfWork;
  /** A first payment the provider answered for another customer or amount is reported. */
  errorReporter: ErrorReporter;
  policy: Pick<AppConfig['billing'], 'pixAutomaticEnabled'>;
}

export interface EndAuthorizationInput {
  authorization: StoredAuthorization;
  state: EndedAuthorizationState;
  /** False for our own cancel: the person asked for it. */
  tell: boolean;
}
