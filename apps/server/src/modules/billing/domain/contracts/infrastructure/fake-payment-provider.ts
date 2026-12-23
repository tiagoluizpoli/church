import type { CalendarDay, Instant } from '@lunalabs/time';
import type {
  ChargeInput,
  PaymentProvider,
  ProviderCharge,
  ProviderCustomerReference,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/** What the fake is configured with (spec #1551 section 5). */
export interface FakePaymentPolicy {
  minimumChargeCents: number;
  /** Days after the due day the boleto can still be paid. */
  boletoValidityDays: number;
}

export interface RefundChargeInput extends ChargeInput {
  /** Omitted for the whole rest of the amount; a part keeps the charge paid in part. */
  amountCents?: number;
  /** The day the money went back, in the provider's days; omitted for today. */
  on?: CalendarDay;
}

export interface ConfirmChargeInput extends ChargeInput {
  /** The day the payer paid, in the provider's days; omitted for today. */
  paidOn?: CalendarDay;
}

export interface LoseChargebackInput extends ChargeInput {
  /** The day the chargeback was lost, in the provider's days; omitted for today. */
  on?: CalendarDay;
}

export interface FindChargeOfMonthInput {
  churchId: ChurchId;
  /** Any day of the month; the charge is the one due in it. */
  month: CalendarDay;
}

export interface CustomerNoticesInput {
  customer: ProviderCustomerReference;
}

/** An event the fake emitted, as its webhook carries it. */
export interface FakePaymentEvent {
  eventId: string;
  type: FakePaymentEventType;
  chargeId: string;
  at: Instant;
}

export type FakePaymentEventType =
  | 'confirmed'
  | 'declined'
  | 'refunded'
  | 'partially-refunded'
  | 'chargeback-requested'
  | 'chargeback-lost'
  | 'cancelled';

/** The webhook body the fake's events travel in: the event id only. */
export interface FakeWebhookRequest {
  body: FakeWebhookBody;
}

export interface FakeWebhookBody {
  eventId: string;
}

/**
 * The fake provider, and what only a fake can do: be told what the payer or
 * the bank did. Each control writes the event a provider's webhook would
 * carry; a control on a charge in the wrong state is refused.
 */
export interface FakePaymentProvider extends PaymentProvider {
  /** The payer paid, today or on the day given. */
  confirm(input: ConfirmChargeInput): Promise<FakePaymentEvent>;
  /** A card payment was declined; the charge stays payable. */
  decline(input: ChargeInput): Promise<FakePaymentEvent>;
  /** Money returned, whole or in part, today or on the day given. */
  refund(input: RefundChargeInput): Promise<FakePaymentEvent>;
  /** The payer asked their bank for the money back; the charge stays paid. */
  requestChargeback(input: ChargeInput): Promise<FakePaymentEvent>;
  /** The chargeback was lost, today or on the day given: the money is gone. */
  loseChargeback(input: LoseChargebackInput): Promise<FakePaymentEvent>;
  /** The Church's newest charge due in the month that isn't cancelled; null with none. */
  findChargeOfMonth(
    input: FindChargeOfMonthInput,
  ): Promise<ProviderCharge | null>;
  /** The provider notices still on for a customer. */
  listEnabledNotices(input: CustomerNoticesInput): Promise<string[]>;
  /** Every event of a charge, oldest first. */
  listEvents(input: ChargeInput): Promise<FakePaymentEvent[]>;
}
