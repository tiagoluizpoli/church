/** The exact provider request: what a retry must resend byte for byte.
 * Every request carries its plain-text alternative. */
export interface EmailRequest {
  from: string;
  to: string | string[];
  subject: string;
  html: string;
  text: string;
}

/** An email ready to deliver; the app may carry more fields with it. */
export interface DeliverableEmail {
  request: EmailRequest;
}

export interface SendEmailResult {
  /** Absent for the capture adapter — nothing was actually dispatched. */
  providerMessageId?: string;
}

/** Where a development/staging email can go: the private Mailpit capture
 * or the real Resend provider. */
export type EmailDestination = 'mailpit' | 'resend';

export interface ConfirmEmailDestinationInput {
  destination: EmailDestination;
}

/**
 * A stored email's routing state. Only the development/staging mode-routing
 * transport reads it; every other transport ignores it.
 */
export interface EmailRouting {
  /** The operator's raw `email_delivery_mode`, frozen when the email was
   * created: untrusted, and absent on older rows. */
  frozenMode: unknown;
  /** Destinations that already confirmed this email: never sent again. */
  confirmed: EmailDestination[];
  /** Persists one destination's confirmation before the next is attempted. */
  confirm(input: ConfirmEmailDestinationInput): Promise<void>;
}

export interface DeliverEmailInput<
  TEmail extends DeliverableEmail = DeliverableEmail,
> {
  email: TEmail;
  /**
   * Stable per delivery (derived from the stored email), so a replay inside
   * the provider's retention window is deduplicated rather than sent twice.
   */
  idempotencyKey?: string;
  routing?: EmailRouting;
}

/** Delivers an already-prepared email; never renders. */
export interface EmailTransport<
  TEmail extends DeliverableEmail = DeliverableEmail,
> {
  deliver(input: DeliverEmailInput<TEmail>): Promise<SendEmailResult>;
}
