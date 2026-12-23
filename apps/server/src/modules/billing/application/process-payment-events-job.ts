import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { IPaymentApplier } from '../domain/contracts/application/payment-applier';
import type { IPixAutomaticManager } from '../domain/contracts/application/pix-automatic-manager';
import type {
  ApplyHintInput,
  ProcessPaymentEventsJobDependencies,
} from '../domain/contracts/application/process-payment-events-job';
import type {
  PaymentHintRepository,
  StoredHintCursor,
} from '../domain/contracts/infrastructure/payment-hint.repository';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';

/** How many hints the job reads at a time; a run reads every batch. */
export const PROCESS_PAYMENT_EVENTS_BATCH_SIZE = 50;

/**
 * Applies each stored webhook hint (spec #1551 section 7): it reads the charge
 * or the Pix Automático authorization again through the provider, applies
 * its state and marks the hint done. A webhook never changes state by itself. Safe to run twice: applying a state
 * again changes nothing. A hint that fails stays for the next run, and the
 * run then fails with the first error, for Timed work's backoff and report.
 */
export class ProcessPaymentEventsJob implements TimedJob {
  readonly name = 'billing.process-payment-events';
  readonly intervalMs: number;
  private readonly paymentProvider: Pick<
    PaymentProvider,
    'provider' | 'getCharge'
  >;
  private readonly paymentHintRepository: Pick<
    PaymentHintRepository,
    'listUnprocessed' | 'markProcessed'
  >;
  private readonly paymentApplier: IPaymentApplier;
  private readonly pixAutomaticManager: Pick<
    IPixAutomaticManager,
    'refreshAuthorization'
  >;

  constructor({
    paymentProvider,
    paymentHintRepository,
    paymentApplier,
    pixAutomaticManager,
    policy,
  }: ProcessPaymentEventsJobDependencies) {
    this.paymentProvider = paymentProvider;
    this.paymentHintRepository = paymentHintRepository;
    this.paymentApplier = paymentApplier;
    this.pixAutomaticManager = pixAutomaticManager;
    this.intervalMs = policy.processPaymentEventsIntervalMs;
  }

  async run(): Promise<void> {
    const provider = this.paymentProvider;
    const repository = this.paymentHintRepository;
    const failures: unknown[] = [];
    let after: StoredHintCursor | undefined;
    do {
      const batch = await repository.listUnprocessed({
        provider: provider.provider,
        limit: PROCESS_PAYMENT_EVENTS_BATCH_SIZE,
        after,
      });
      for (const hint of batch) {
        try {
          await this.apply({ hint });
          await repository.markProcessed({ id: hint.id, at: now() });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  private async apply({ hint }: ApplyHintInput): Promise<void> {
    const { target } = hint;
    if (target.kind === 'authorization') {
      await this.pixAutomaticManager.refreshAuthorization({
        reference: target.authorizationId,
      });
      return;
    }
    const readAt = now();
    const charge = await this.paymentProvider.getCharge({
      chargeId: target.chargeId,
    });
    // A charge the provider doesn't know names no Bill of ours.
    if (charge) await this.paymentApplier.apply({ charge, readAt });
  }
}
