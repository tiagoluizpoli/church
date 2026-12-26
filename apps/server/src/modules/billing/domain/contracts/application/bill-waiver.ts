import type { CalendarDay } from '@lunalabs/time';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type {
  IBillSettler,
  SettleOutcome,
} from '@/modules/billing/domain/contracts/application/bill-settler';
import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type {
  BillRepository,
  ChurchBillSummary,
} from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type {
  ChargeKind,
  ChargeRepository,
  LockedBill,
  StoredCharge,
} from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProvider,
  PaymentProviderName,
  ProviderChargeId,
  ProviderChargeStatus,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { OperatorActionRepository } from '@/modules/core/domain/contracts/infrastructure/operator-action.repository';
import type { Church } from '@/modules/core/domain/entities/church';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The provider BILLING_PROVIDER configures, or `off`. */
export type ConfiguredProvider = PaymentProviderName | 'off';

export interface WaiveInput {
  churchSlug: string;
  /** The Bill's month, its 1st. */
  month: CalendarDay;
  /** The configured Platform Operator's User. */
  operatorId: string;
  /** Trimmed, 1 to 500 characters; kept only in the Operator Action. */
  reason: string;
  /** Without it, only the preview: nothing written, no provider call. */
  confirm: boolean;
}

/** The Church the slug resolved to. */
export interface WaivedChurch {
  name: string;
  slug: string;
}

/** What the operator reads before `--confirm`. */
export interface WaiverPreview {
  church: WaivedChurch;
  month: CalendarDay;
  totalCentavos: number;
  dueOn: CalendarDay;
  /** B4's overdue rule, now. */
  overdue: boolean;
  /** The Bill's payable charge; null with none. */
  charge: {
    provider: PaymentProviderName;
    kind: ChargeKind;
    state: ProviderChargeStatus;
  } | null;
  /** A Module of the Church is locked. */
  locked: boolean;
  lockWaiting: boolean;
  automaticTurnOffWaiting: boolean;
  /** Another Bill of the Church is overdue now: any Lock stays. */
  otherBillOverdue: boolean;
}

/**
 * Each answer of `operator waive` (spec #1554 section 3); the script words
 * them and picks the exit code.
 */
export type WaiveOutcome =
  | { kind: 'preview'; preview: WaiverPreview }
  | {
      kind: 'waived';
      church: WaivedChurch;
      month: CalendarDay;
      totalCentavos: number;
      settled: SettleOutcome['kind'];
    }
  /** Its day in the Church's time zone; null when no record holds it. */
  | { kind: 'already-waived'; on: CalendarDay | null }
  | { kind: 'below-minimum' }
  | { kind: 'paid' }
  | { kind: 'nothing-to-pay' }
  | { kind: 'no-bill' }
  | {
      kind: 'other-provider';
      chargeProvider: PaymentProviderName;
      configured: ConfiguredProvider;
    }
  /** The cancel had no answer or failed: nothing written. */
  | { kind: 'provider-failed'; cause: string }
  /** The provider answered "already paid"; the payment is applied. */
  | { kind: 'already-paid' }
  | { kind: 'paid-meanwhile' }
  /** A new or replacement charge, a refund, or the Church deleted. */
  | { kind: 'changed-meanwhile' }
  /** The commit failed after the charge was cancelled, at the provider and in our row. */
  | { kind: 'not-waived-after-cancel'; cause: string }
  /** The commit failed on a Bill with no live charge: nothing written. */
  | { kind: 'not-waived'; cause: string };

/**
 * The Platform Operator's Waiver of one whole unpaid Bill: the charge
 * cancelled first, at the provider and then our row in its own transaction,
 * then the Bill forgiven, its Operator Action, its bell and B4's settle step
 * in one commit under the Church's lock.
 */
export interface IBillWaiver {
  waive(input: WaiveInput): Promise<WaiveOutcome>;
}

export interface BillWaiverDependencies {
  churchRepository: Pick<ChurchRepository, 'getBySlug'>;
  billRepository: Pick<BillRepository, 'findChurchBillOfMonth'>;
  chargeRepository: Pick<
    ChargeRepository,
    'findPayableCharge' | 'lockBill' | 'waiveBill'
  >;
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
  /** Null with BILLING_PROVIDER=off: only a Bill with no charge is waived. */
  paymentApplier: Pick<IPaymentApplier, 'cancel'> | null;
  provider: ConfiguredProvider;
  /** Finds a charge the provider made but we never stored; null as above. */
  paymentProvider: Pick<PaymentProvider, 'findLiveCharge'> | null;
  operatorActions: Pick<
    OperatorActionRepository,
    'record' | 'findBillWaivedAt'
  >;
  billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  billSettler: IBillSettler;
  billingStanding: Pick<IBillingStanding, 'getStanding'>;
  unitOfWork: UnitOfWork;
  /** An invalid Grace Period setting, read by the preview. */
  logError: (message: string) => void;
}

export interface CommitWaiverInput {
  input: WaiveInput;
  church: Church;
  bill: ChurchBillSummary;
  payable: StoredCharge | null;
  /** The provider's id of the charge just cancelled, stored or not; null with none. */
  cancelled: ProviderChargeId | null;
}

export interface LiveChargeReferenceInput {
  billId: string;
  payable: StoredCharge | null;
}

export interface AfterAlreadyPaidInput {
  input: WaiveInput;
  church: Church;
  billId: string;
  /** Our row of the charge the provider answered "already paid" for; null when we never stored it. */
  payable: StoredCharge | null;
}

export interface LostWaiverRaceInput {
  locked: LockedBill;
  church: Church;
  tx: TransactionContext;
}

export interface AlreadyWaivedInput {
  billId: string;
  church: Church;
  tx: TransactionContext;
}

export interface WaiverPreviewInput {
  church: Church;
  bill: ChurchBillSummary;
  payable: StoredCharge | null;
}
