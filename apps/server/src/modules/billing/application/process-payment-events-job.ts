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
  StoredPaymentHint,
} from '../domain/contracts/infrastructure/payment-hint.repository';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';
import { runWithinLimit } from './limited-run';

/** How many hints the job reads at a time; a run reads on until its time is up. */
export const PROCESS_PAYMENT_EVENTS_BATCH_SIZE = 50;

/**
 * Applies each stored webhook hint (spec #1551 section 7): it reads the charge
 * or the Pix Automático authorization again through the provider, applies
 * its state and marks the hint done. A webhook never changes state by itself. Safe to run twice: applying a state
 * again changes nothing. A hint that fails stays for a later run, and the
 * run then fails with the first error, for Timed work's backoff and report. A
 * run that stops at `billing.providerRunLimitMs` is continued by the next
 * from there.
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
  private readonly runLimitMs: number;
  /** Where the last run stopped; undefined once one reached the end. */
  private stoppedAt: StoredPaymentHint | undefined;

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
    this.runLimitMs = policy.providerRunLimitMs;
  }

  async run(): Promise<void> {
    const provider = this.paymentProvider;
    const repository = this.paymentHintRepository;
    const failures: unknown[] = [];
    this.stoppedAt = await runWithinLimit({
      limitMs: this.runLimitMs,
      after: this.stoppedAt,
      list: (after) =>
        repository.listUnprocessed({
          provider: provider.provider,
          limit: PROCESS_PAYMENT_EVENTS_BATCH_SIZE,
          after,
        }),
      handle: async (hint) => {
        try {
          await this.apply({ hint });
          await repository.markProcessed({ id: hint.id, at: now() });
        } catch (error) {
          failures.push(error);
        }
      },
    });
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
