import type { Resend } from 'resend';

export interface ResendEmailTransportOptions {
  apiKey: string;
}

export interface SendViaResendInput {
  request: Parameters<Resend['emails']['send']>[0];
  idempotencyKey?: string;
}

export interface IsRetryableInput {
  name: string;
  statusCode: number;
}
