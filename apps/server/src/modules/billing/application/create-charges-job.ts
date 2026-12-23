import type { TimedJob } from '@lunalabs/timed-work';
import type { IBillCharger } from '../domain/contracts/application/bill-charger';
import type { CreateChargesJobDependencies } from '../domain/contracts/application/create-charges-job';
import type { ChargeRepository } from '../domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';

/** How many Bills the job reads at a time; a run reads every batch. */
export const CREATE_CHARGES_BATCH_SIZE = 20;

/**
 * Charges every unpaid Bill of a Church that has a payer, at least the
 * provider's minimum and no payable charge (spec #1551 section 6). Safe to
 * run twice: the provider answers a Bill's live charge again, and a Bill has
 * one payable charge at most. A run reads every batch, because a Bill the
 * provider refuses stays due and must not hide those behind it; the run then
 * fails with the first error, so Timed work backs off and reports the 5th
 * failure in a row.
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

  constructor({
    paymentProvider,
    chargeRepository,
    billCharger,
    policy,
  }: CreateChargesJobDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.billCharger = billCharger;
    this.intervalMs = policy.createChargesIntervalMs;
  }

  async run(): Promise<void> {
    const minimumChargeCents = this.paymentProvider.minimumChargeCents();
    const failures: unknown[] = [];
    let after: string | undefined;
    do {
      const batch = await this.chargeRepository.listChargeableBills({
        minimumChargeCents,
        limit: CREATE_CHARGES_BATCH_SIZE,
        after,
      });
      for (const bill of batch) {
        try {
          await this.billCharger.chargeBill({ bill });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1)?.billId;
    } while (after);
    if (failures.length > 0) throw failures[0];
  }
}
