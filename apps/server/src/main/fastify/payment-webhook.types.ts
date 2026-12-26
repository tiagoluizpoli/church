import type { AppConfig } from '@church/app-config';
import type { FastifyInstance } from 'fastify';
import type { IPaymentHintRecorder } from '@/modules/billing/domain/contracts/application/payment-hint-recorder';

export interface RegisterPaymentWebhookInput {
  app: FastifyInstance;
  /** Null with `BILLING_PROVIDER=off`: no route. */
  webhook: PaymentWebhookWiring | null;
}

export interface PaymentWebhookWiring {
  recorder: IPaymentHintRecorder;
  settings: AppConfig['billing']['paymentWebhook'];
}
