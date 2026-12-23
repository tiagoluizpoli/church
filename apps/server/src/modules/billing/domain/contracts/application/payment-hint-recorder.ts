import type { PaymentHintRepository } from '@/modules/billing/domain/contracts/infrastructure/payment-hint.repository';
import type {
  ParseWebhookInput,
  PaymentProvider,
  RefusedWebhook,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

/** Stored, already stored (a redelivery: nothing more is stored), or refused. */
export type RecordHintOutcome =
  | { outcome: 'stored' }
  | { outcome: 'duplicate' }
  | RefusedWebhook;

/**
 * Stores a webhook's hint (spec #1551 section 7): the event id, its type and
 * the charge to read again, never the payload. A failed store throws, so the
 * provider sends the event again.
 */
export interface IPaymentHintRecorder {
  record(input: ParseWebhookInput): Promise<RecordHintOutcome>;
}

export interface PaymentHintRecorderDependencies {
  paymentProvider: Pick<PaymentProvider, 'provider' | 'parseWebhook'>;
  paymentHintRepository: PaymentHintRepository;
}
