import { now } from '@lunalabs/time';
import type {
  IPaymentHintRecorder,
  PaymentHintRecorderDependencies,
  RecordHintOutcome,
} from '../domain/contracts/application/payment-hint-recorder';
import type { PaymentHintRepository } from '../domain/contracts/infrastructure/payment-hint.repository';
import type {
  ParseWebhookInput,
  PaymentProvider,
} from '../domain/contracts/infrastructure/payment-provider';

/**
 * Stores a webhook's hint once it is authentic (spec #1551 section 7): the
 * event id, its type and the charge or authorization to read again, never
 * the payload. The webhook route and the operator's `simulate-payment` both
 * go through it; `billing.process-payment-events` applies it.
 */
export class PaymentHintRecorder implements IPaymentHintRecorder {
  private readonly paymentProvider: Pick<
    PaymentProvider,
    'provider' | 'parseWebhook'
  >;
  private readonly paymentHintRepository: PaymentHintRepository;

  constructor({
    paymentProvider,
    paymentHintRepository,
  }: PaymentHintRecorderDependencies) {
    this.paymentProvider = paymentProvider;
    this.paymentHintRepository = paymentHintRepository;
  }

  async record(input: ParseWebhookInput): Promise<RecordHintOutcome> {
    const { provider } = this.paymentProvider;
    const parsed = await this.paymentProvider.parseWebhook(input);
    if (parsed.outcome === 'refused') return parsed;
    const { hint } = parsed;
    const { target } = hint;
    const repository = this.paymentHintRepository;
    const churchId =
      target.kind === 'charge'
        ? await repository.findChurchOfCharge({
            provider,
            reference: target.chargeId,
          })
        : await repository.findChurchOfAuthorization({
            provider,
            reference: target.authorizationId,
          });
    const stored = await repository.store({
      provider,
      hint,
      churchId,
      receivedAt: now(),
    });
    return { outcome: stored ? 'stored' : 'duplicate' };
  }
}
