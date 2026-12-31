import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/**
 * The payment seam (spec #1551 section 5): the one way Billing talks to a
 * payment provider. The fake and the Asaas adapter implement it, and both pass
 * the contract suite. Pix Automático's operations (section 8) are unproven
 * against Asaas until ticket 12 (#1796).
 */

/** Which provider a stored customer, charge or hint belongs to. */
export type PaymentProviderName = 'fake' | 'asaas';

/** The provider's id for a customer, kept per Church. */
export type ProviderCustomerReference = string;

/** The provider's id for a charge. */
export type ProviderChargeId = string;

/** Who pays: the Bill's payer snapshot. The provider gets only these two. */
export interface ProviderPayer {
  name: string;
  /** CPF or CNPJ, digits and letters only. */
  document: string;
}

export interface EnsureCustomerInput {
  churchId: ChurchId;
  /** The customer the Church already has at the provider; null for its first. */
  customer: ProviderCustomerReference | null;
  payer: ProviderPayer;
}

/** A customer whose provider notices are all off, read back after switching them off. */
export interface EnsuredCustomer {
  customer: ProviderCustomerReference;
  noticesCheckedAt: Instant;
}

export interface CreateChargeInput {
  customer: ProviderCustomerReference;
  /**
   * The Bill's id. A second create with it answers the Bill's live charge:
   * payable, paid, refunded in part or with a chargeback requested. After a
   * cancel, a whole refund or a lost chargeback it creates a new charge.
   */
  reference: string;
  amountCents: number;
  /** The provider due day. */
  dueDay: CalendarDay;
  /**
   * The active Pix Automático authorization the charge goes through: Pix
   * only, settled by the payer's bank on the due day. Omitted for an
   * ordinary charge, where the payer chooses Pix, boleto or card.
   */
  authorizationId?: ProviderAuthorizationId;
}

export interface FindLiveChargeInput {
  /** The Bill's id. */
  reference: string;
}

export interface ChargeInput {
  chargeId: ProviderChargeId;
}

/** A charge's state, normalized. */
export type ProviderChargeState =
  | PayableChargeState
  | PaidChargeState
  | RefundedChargeState
  | ChargebackRequestedChargeState
  | ChargebackLostChargeState
  | CancelledChargeState;

export type ProviderChargeStatus = ProviderChargeState['status'];

export interface PayableChargeState {
  status: 'payable';
}

export interface PaidChargeState {
  status: 'paid';
  /** The day the payer paid, as the provider records it. */
  paidOn: CalendarDay;
}

export interface RefundedChargeState {
  status: 'refunded';
  paidOn: CalendarDay;
  /**
   * The day the money (the last part of it) returned; null when the provider
   * doesn't say (Asaas reports a lost chargeback as refunded, with no day).
   * Never invented: the caller keeps the day it learnt of it apart.
   */
  refundedOn: CalendarDay | null;
  refundedCents: number;
  /** True when the whole amount returned; false for a partial refund. */
  whole: boolean;
}

export interface ChargebackRequestedChargeState {
  status: 'chargeback-requested';
  paidOn: CalendarDay;
}

export interface ChargebackLostChargeState {
  status: 'chargeback-lost';
  paidOn: CalendarDay;
  /** The day the money was gone. */
  lostOn: CalendarDay;
}

export interface CancelledChargeState {
  status: 'cancelled';
}

/** What a payer paid with. */
export type PaidWith = 'pix' | 'boleto' | 'card';

export interface ProviderCharge {
  chargeId: ProviderChargeId;
  customer: ProviderCustomerReference;
  reference: string;
  amountCents: number;
  dueDay: CalendarDay;
  state: ProviderChargeState;
  /** Null until it is paid, or when the provider doesn't say. */
  paidWith: PaidWith | null;
  /** The provider's receipt (comprovante); null until it is paid, or with none. */
  receiptUrl: string | null;
}

/** A cancel answers cancelled, or "already paid" with the day it was. */
export type CancelChargeResult =
  | CancelledChargeResult
  | AlreadyPaidChargeResult;

export interface CancelledChargeResult {
  outcome: 'cancelled';
}

export interface AlreadyPaidChargeResult {
  outcome: 'already-paid';
  paidOn: CalendarDay;
}

export interface PixInstructions {
  /** The Pix copy-and-paste code. */
  copyPaste: string;
  /** The QR code as a base64 PNG. */
  qrImagePngBase64: string;
}

export interface BoletoInstructions {
  /** The boleto's digitable line. */
  line: string;
  /** The boleto PDF; null where the provider has none. */
  pdfUrl: string | null;
  /** The last day the boleto can be paid. */
  validUntil: CalendarDay;
}

/** How a payable charge is paid. Card is paid on the provider's page only. */
export interface PaymentInstructions {
  pix: PixInstructions;
  /** Null for a Pix-only charge: a Pix Automático one, or its first payment. */
  boleto: BoletoInstructions | null;
  /** The provider's page for card; null while the provider gives no page. */
  cardPageUrl: string | null;
}

export interface FindChangedChargesInput {
  /** The states to list; at least one. */
  statuses: ProviderChargeStatus[];
  /**
   * A lower bound, in the provider's calendar: no charge whose state changed
   * on or after this day is missed, and older ones may be listed too (Asaas
   * filters by created, paid, credited or due day only). The caller applies
   * each listed state idempotently.
   */
  changedSince: CalendarDay;
  /** The page to read: null for the first, then the previous `nextCursor`. */
  cursor: ChangedChargesCursor | null;
  /** The page size, 1 to 100 (Asaas's largest page). */
  limit: number;
}

/** Opaque to the caller: only the adapter that answered it reads it. */
export type ChangedChargesCursor = string;

export interface ChangedChargesPage {
  charges: ProviderCharge[];
  /** The next page's cursor; null at the end. */
  nextCursor: ChangedChargesCursor | null;
}

export interface DeleteCustomerInput {
  customer: ProviderCustomerReference;
}

export interface FindChurchCustomersInput {
  churchId: ChurchId;
}

/** Request headers as the HTTP layer hands them over. */
export type WebhookHeaders = Readonly<
  Record<string, string | string[] | undefined>
>;

export interface ParseWebhookInput {
  headers: WebhookHeaders;
  body: unknown;
}

/** What a webhook names to be read again; the payload itself is never kept. */
export type PaymentHintTarget = ChargeHintTarget | AuthorizationHintTarget;

export interface ChargeHintTarget {
  kind: 'charge';
  chargeId: ProviderChargeId;
}

/** Pix Automático's authorization (ticket 8a). */
export interface AuthorizationHintTarget {
  kind: 'authorization';
  authorizationId: string;
}

export interface PaymentHint {
  /** The provider's event id, stable across redeliveries. */
  eventId: string;
  /** The provider's event type, as it names it. */
  type: string;
  target: PaymentHintTarget;
}

/** A webhook is a hint, or refused: not authentic, or not one we read. */
export type ParsedWebhook = ParsedWebhookHint | RefusedWebhook;

export interface ParsedWebhookHint {
  outcome: 'hint';
  hint: PaymentHint;
}

export interface RefusedWebhook {
  outcome: 'refused';
  reason: 'unauthentic' | 'malformed';
}

/** The provider's id for a Pix Automático authorization. */
export type ProviderAuthorizationId = string;

/**
 * An authorization's state, normalized: pending until its first payment
 * activates it, active, or ended (cancelled by either side, expired, or
 * refused by the payer's bank).
 */
export type ProviderAuthorizationStatus =
  | 'pending'
  | 'active'
  | 'cancelled'
  | 'expired'
  | 'refused';

export interface ProviderAuthorization {
  authorizationId: ProviderAuthorizationId;
  customer: ProviderCustomerReference;
  /** Our reference for it: the Church's id without hyphens. */
  contractId: string;
  status: ProviderAuthorizationStatus;
}

export interface CreateAuthorizationInput {
  customer: ProviderCustomerReference;
  /**
   * The Church's id without hyphens, 32 characters (Asaas takes 35). A second
   * create with it answers the pending or active authorization.
   */
  contractId: string;
  /** The first payment's Bill: its id, the reference of its charge. */
  reference: string;
  amountCents: number;
  /** The first month the authorization charges after its first payment. */
  startDay: CalendarDay;
}

/**
 * A new authorization (or the live one again) with its first payment: an
 * immediate Pix QR code whose payment activates it. Monthly, its charges
 * created by us, with no fixed value, retried three times in seven days.
 */
export interface CreatedAuthorization {
  authorization: ProviderAuthorization;
  /** The first payment's charge, with the Bill's id as its reference. */
  firstCharge: ProviderCharge;
  /** Its Pix QR code: paying it pays the Bill and activates the authorization. */
  pix: PixInstructions;
}

export interface AuthorizationInput {
  authorizationId: ProviderAuthorizationId;
}

/**
 * A Pix Automático charge's payment instruction: what the payer's bank was
 * told to settle. Awaiting until it is scheduled; refused when an attempt
 * failed; done once settled; cancelled with its authorization or when the
 * charge was paid another way.
 */
export type ProviderInstructionStatus =
  | 'awaiting'
  | 'scheduled'
  | 'refused'
  | 'cancelled'
  | 'done';

export interface ProviderInstruction {
  status: ProviderInstructionStatus;
  /** 0 for the attempt on the due day, then 1, 2 and 3 for each retry. */
  attempt: number;
  /** The day this attempt settles on. */
  settlesOn: CalendarDay;
}

export interface RequestRetryInput {
  /** A Pix Automático charge whose latest attempt was refused. */
  chargeId: ProviderChargeId;
  /** The day the payer's bank tries again; later than the provider's today. */
  day: CalendarDay;
}

export interface PaymentProvider {
  /** Which provider this is: every row Billing keeps of it names it. */
  readonly provider: PaymentProviderName;
  /**
   * Creates the Church's customer, or updates the one it has, with the
   * provider's notices off, then reads its notices and switches off any
   * still on. Fails when one stays on.
   */
  ensureCustomer(input: EnsureCustomerInput): Promise<EnsuredCustomer>;
  /** Refuses an amount below `minimumChargeCents`. Idempotent by `reference` while the charge is live. */
  createCharge(input: CreateChargeInput): Promise<ProviderCharge>;
  /** Null for a charge the provider doesn't know. */
  getCharge(input: ChargeInput): Promise<ProviderCharge | null>;
  /**
   * The Bill's live charge, the one a second create would answer, stored by us
   * or not; null with none.
   */
  findLiveCharge(input: FindLiveChargeInput): Promise<ProviderCharge | null>;
  /**
   * Cancelled (again, if it already was), or "already paid". After "already
   * paid" the caller reads the charge again and applies its state: it may have
   * been refunded since.
   */
  cancelCharge(input: ChargeInput): Promise<CancelChargeResult>;
  /** Refuses a charge that isn't payable. */
  getPaymentInstructions(input: ChargeInput): Promise<PaymentInstructions>;
  /** Charges in the given states, a page at a time; see `changedSince`. */
  findChangedCharges(
    input: FindChangedChargesInput,
  ): Promise<ChangedChargesPage>;
  /**
   * Removes the customer and cancels its payable charges; a paid one is not
   * refunded. Deleting a customer already deleted succeeds, so a clean-up
   * retried after a lost reply (#1789) does no harm.
   */
  deleteCustomer(input: DeleteCustomerInput): Promise<void>;
  /**
   * The Church's customers not deleted, found by our reference for them, the
   * Church's id: one whose create we never stored is found too.
   */
  findChurchCustomers(
    input: FindChurchCustomersInput,
  ): Promise<ProviderCustomerReference[]>;
  /** Checks the webhook is authentic and names what to read again. */
  parseWebhook(input: ParseWebhookInput): Promise<ParsedWebhook>;
  /** The smallest amount the provider takes (open decision N1). */
  minimumChargeCents(): number;
  /**
   * Creates a Pix Automático authorization with its first payment, for the
   * Bill named by `reference`. Idempotent by `contractId` while pending or
   * active, and the first charge by `reference` while live. Refuses an amount
   * below the minimum and a customer it doesn't know.
   */
  createAuthorization(
    input: CreateAuthorizationInput,
  ): Promise<CreatedAuthorization>;
  /** Null for an authorization the provider doesn't know. */
  getAuthorization(
    input: AuthorizationInput,
  ): Promise<ProviderAuthorization | null>;
  /**
   * Cancels a pending or active authorization: no new charge goes through it
   * and its scheduled instructions are cancelled. One already ended is left
   * as it is, so a retried cancel does no harm. Refuses one it doesn't know.
   */
  cancelAuthorization(input: AuthorizationInput): Promise<void>;
  /**
   * The charge's latest payment instruction; null for a charge with none yet
   * or one that isn't Pix Automático's.
   */
  getInstruction(input: ChargeInput): Promise<ProviderInstruction | null>;
  /**
   * Asks the payer's bank to try a refused attempt again on `day`, the same
   * amount. Refuses a charge whose latest attempt wasn't refused, a fourth
   * retry, and a day not after today or past seven days after the due day.
   */
  requestRetry(input: RequestRetryInput): Promise<void>;
}
