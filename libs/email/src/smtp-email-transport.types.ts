export interface SmtpEmailTransportOptions {
  host: string;
  port: number;
  /** Implicit TLS (port 465); otherwise STARTTLS is used when offered. */
  secure: boolean;
  /** Fail instead of sending in plaintext when STARTTLS is not offered. */
  requireTls?: boolean;
  user?: string;
  password?: string;
}

/** The fields of nodemailer's SMTP result this transport relies on. */
export interface SmtpDelivery {
  messageId: string;
  rejected?: Array<string | { address: string }>;
  rejectedErrors?: unknown[];
}
