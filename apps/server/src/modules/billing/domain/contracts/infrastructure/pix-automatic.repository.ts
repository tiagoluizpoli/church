import type { CalendarDay, Instant } from '@lunalabs/time';
import type { StoredCharge } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProviderName,
  ProviderAuthorizationStatus,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/**
 * An authorization's state as we keep it: the provider's, but one the
 * provider cancelled while we held it live is `revoked` (the payer cancelled
 * it at the bank); `cancelled` is only our own cancel.
 */
export type StoredAuthorizationState = ProviderAuthorizationStatus | 'revoked';

/** The states an authorization is live in: pending, then active. */
export type LiveAuthorizationState = 'pending' | 'active';

/** A Church's Pix Automático authorization as we keep it. */
export interface StoredAuthorization {
  id: string;
  churchId: ChurchId;
  provider: PaymentProviderName;
  /** The provider's id for the authorization. */
  reference: string;
  state: StoredAuthorizationState;
}

export interface FindLiveAuthorizationInput {
  churchId: ChurchId;
  provider: PaymentProviderName;
  tx?: TransactionContext;
}

export interface FindAuthorizationInput {
  provider: PaymentProviderName;
  reference: string;
  tx?: TransactionContext;
}

export interface SaveAuthorizationInput {
  churchId: ChurchId;
  provider: PaymentProviderName;
  reference: string;
  state: ProviderAuthorizationStatus;
  createdAt: Instant;
  tx: TransactionContext;
}

export interface SetAuthorizationStateInput {
  authorizationId: string;
  state: StoredAuthorizationState;
  /** When we learnt it: its activation, or its end. */
  at: Instant;
  tx: TransactionContext;
}

export interface ListLiveAuthorizationsInput {
  provider: PaymentProviderName;
  limit: number;
  /** The last authorization of the batch before; omitted for the first batch. */
  after?: string;
}

export interface ListPayablePixAutomaticChargesInput {
  provider: PaymentProviderName;
  limit: number;
  /** The last charge of the batch before; omitted for the first batch. */
  after?: string;
}

/** A payable Pix Automático charge, as `billing.check-pix-automatic` reads it. */
export interface PayablePixAutomaticCharge {
  charge: StoredCharge;
  churchId: ChurchId;
  /** Our due day of its Bill. */
  dueOn: CalendarDay;
  /** The Church's time zone: "today" for the due-day rules. */
  timeZone: string;
  /** How many of its attempts we learnt failed. */
  failedAttempts: number;
  authorizationState: StoredAuthorizationState;
}

export interface ListChargesOfAuthorizationInput {
  authorizationId: string;
}

export interface HasCancelledPixAutomaticChargeInput {
  billId: string;
  tx?: TransactionContext;
}

export interface RecordFailedAttemptsInput {
  chargeId: string;
  /** The count it had when read: nothing changes if another run moved it. */
  from: number;
  to: number;
  tx: TransactionContext;
}

export interface LinkChargeInput {
  provider: PaymentProviderName;
  /** The provider's id of the charge. */
  reference: string;
  /** Ours, of the authorization the charge is the first payment of. */
  authorizationId: string;
  tx: TransactionContext;
}

export interface FindLatestAuthorizationInput {
  churchId: ChurchId;
  provider: PaymentProviderName;
}

/** The latest authorization's state, and whether its first payment had activated it. */
export interface LatestStoredAuthorization {
  state: StoredAuthorizationState;
  wasActive: boolean;
}

export interface FindUnpaidBillInput {
  churchId: ChurchId;
}

/** The Bill "Pagar e ativar" makes the first payment of. */
export interface UnpaidChurchBill {
  billId: string;
  totalCentavos: number;
  timeZone: string;
}

/**
 * Pix Automático's rows (spec #1551 section 8): each Church's authorizations
 * and what the charges going through them need. At most one authorization
 * is pending or active per Church.
 */
export interface PixAutomaticRepository {
  /** The Church's pending or active authorization; null with none. */
  findLiveAuthorization(
    input: FindLiveAuthorizationInput,
  ): Promise<StoredAuthorization | null>;
  findAuthorization(
    input: FindAuthorizationInput,
  ): Promise<StoredAuthorization | null>;
  /** The Church's latest authorization (created, then id); null with none. */
  findLatestAuthorization(
    input: FindLatestAuthorizationInput,
  ): Promise<LatestStoredAuthorization | null>;
  /** Writes it, or answers the one already kept with its reference. */
  saveAuthorization(
    input: SaveAuthorizationInput,
  ): Promise<StoredAuthorization>;
  /**
   * Moves it to the state: active keeps when it was activated, an end when
   * it ended. Answers the live state it moved from (an end tells only one
   * that had been active), or null when it was in that state already or had
   * ended, which stays as it was.
   */
  setAuthorizationState(
    input: SetAuthorizationStateInput,
  ): Promise<LiveAuthorizationState | null>;
  /** Pending and active authorizations, by id, for reconciliation. */
  listLiveAuthorizations(
    input: ListLiveAuthorizationsInput,
  ): Promise<StoredAuthorization[]>;
  /** Payable Pix Automático charges of a Church's Bill, by charge id. */
  listPayablePixAutomaticCharges(
    input: ListPayablePixAutomaticChargesInput,
  ): Promise<PayablePixAutomaticCharge[]>;
  /** The payable charges going through the authorization. */
  listPayableChargesOfAuthorization(
    input: ListChargesOfAuthorizationInput,
  ): Promise<StoredCharge[]>;
  /** True once the Bill had a Pix Automático charge cancelled: it is charged the ordinary way since. */
  hasCancelledPixAutomaticCharge(
    input: HasCancelledPixAutomaticChargeInput,
  ): Promise<boolean>;
  /** True when it moved from `from` to `to`; false when another run moved it first. */
  recordFailedAttempts(input: RecordFailedAttemptsInput): Promise<boolean>;
  /** The Church's latest unpaid Bill; null with none. */
  findUnpaidBill(input: FindUnpaidBillInput): Promise<UnpaidChurchBill | null>;
  /**
   * Marks the charge as the authorization's first payment, whoever stored
   * it: a create of the Bill's charge in between answers the same one.
   */
  linkCharge(input: LinkChargeInput): Promise<void>;
}
