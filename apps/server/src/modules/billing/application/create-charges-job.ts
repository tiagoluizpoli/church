import type { TimedJob } from '@lunalabs/timed-work';
import type { IBillCharger } from '../domain/contracts/application/bill-charger';
import type { LogError } from '../domain/contracts/application/charge-failure-line';
import type { CreateChargesJobDependencies } from '../domain/contracts/application/create-charges-job';
import type {
  ChargeableBill,
  ChargeRepository,
} from '../domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';
import { chargeFailureLine } from './charge-failure-line';
import { runWithinLimit } from './limited-run';

/** How many Bills the job reads at a time; a run reads on until its time is up. */
export const CREATE_CHARGES_BATCH_SIZE = 20;

/**
 * Charges every unpaid Bill of a Church that has a payer, at least the
 * provider's minimum and no payable charge (spec #1551 section 6). Safe to
 * run twice: the provider answers a Bill's live charge again, and a Bill has
 * one payable charge at most. A run reads batch after batch, because a Bill
 * the provider refuses stays due and must not hide those behind it; one that
 * stops at `billing.providerRunLimitMs` is continued by the next from there.
 * A run with a failure then fails with the first error, so Timed work backs
 * off and reports the 5th failure in a row. Each failing Bill gets a line of
 * its own.
 */
export class CreateChargesJob implements TimedJob {
  readonly name = 'billing.create-charges';
  readonly intervalMs: number;
  private readonly paymentProvider: Pick<PaymentProvider, 'minimumChargeCents'>;
  private readonly chargeRepository: Pick<
    ChargeRepository,
    'listChargeableBills'
  >;
  private readonly billCharger: IBillCharger;
  private readonly logError: LogError;
  private readonly runLimitMs: number;
  /** Where the last run stopped; undefined once one reached the end. */
  private stoppedAt: ChargeableBill | undefined;

  constructor({
    paymentProvider,
    chargeRepository,
    billCharger,
    policy,
    logError,
  }: CreateChargesJobDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.billCharger = billCharger;
    this.logError = logError;
    this.intervalMs = policy.createChargesIntervalMs;
    this.runLimitMs = policy.providerRunLimitMs;
  }

  async run(): Promise<void> {
    const minimumChargeCents = this.paymentProvider.minimumChargeCents();
    const failures: unknown[] = [];
    this.stoppedAt = await runWithinLimit({
      limitMs: this.runLimitMs,
      after: this.stoppedAt,
      list: (after) =>
        this.chargeRepository.listChargeableBills({
          minimumChargeCents,
          limit: CREATE_CHARGES_BATCH_SIZE,
          after: after?.billId,
        }),
      handle: async (bill) => {
        try {
          await this.billCharger.chargeBill({ bill });
        } catch (error) {
          const { churchId, billId } = bill;
          this.logError(
            chargeFailureLine({ job: this.name, churchId, billId, error }),
          );
          failures.push(error);
        }
      },
    });
    if (failures.length > 0) throw failures[0];
  }
}
