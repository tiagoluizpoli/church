import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/**
 * The payment seam (spec #1551 section 5): the one way Billing talks to a
 * payment provider. The fake and the Asaas adapter implement it, and both pass
 * the contract suite. Ticket 8a (#1792) adds the Pix Automático operations.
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

export interface ProviderCharge {
  chargeId: ProviderChargeId;
  customer: ProviderCustomerReference;
  reference: string;
  amountCents: number;
  dueDay: CalendarDay;
  state: ProviderChargeState;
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
  /** The boleto PDF; null where the provider has none (the fake). */
  pdfUrl: string | null;
  /** The last day the boleto can be paid. */
  validUntil: CalendarDay;
}

/** How a payable charge is paid. Card is paid on the provider's page only. */
export interface PaymentInstructions {
  pix: PixInstructions;
  boleto: BoletoInstructions;
  /** The provider's page for card; null where the provider has none (the fake). */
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
  /** Checks the webhook is authentic and names what to read again. */
  parseWebhook(input: ParseWebhookInput): Promise<ParsedWebhook>;
  /** The smallest amount the provider takes (open decision N1). */
  minimumChargeCents(): number;
}
