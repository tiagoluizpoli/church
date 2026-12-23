import type { TimedJob } from '@lunalabs/timed-work';
import type { CleanProviderJobDependencies } from '../domain/contracts/application/clean-provider-job';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';
import type { ProviderCleanUpRepository } from '../domain/contracts/infrastructure/provider-clean-up.repository';

/** How many rows the job reads at a time; a run reads every batch. */
export const CLEAN_PROVIDER_BATCH_SIZE = 20;

/**
 * After a Church was deleted whole (#1545 W8, spec #1551 section 11): deletes
 * its customer at the provider, so its name and document don't stay at a
 * processor with no Church behind them; that also cancels its unpaid
 * charges. A row goes once its call succeeded; a failed call stays for the
 * next run, which then fails with the first error, so Timed work backs off
 * and reports the 5th failure in a row. A row of another provider waits for
 * it, as every row does with `BILLING_PROVIDER=off`, which runs no job. Ticket 8a adds the Pix Automático authorization's cancel.
 */
export class CleanProviderJob implements TimedJob {
  readonly name = 'billing.clean-provider';
  readonly intervalMs: number;
  private readonly paymentProvider: Pick<
    PaymentProvider,
    'provider' | 'deleteCustomer'
  >;
  private readonly providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'listCleanUps' | 'removeCleanUp'
  >;

  constructor({
    paymentProvider,
    providerCleanUpRepository,
    policy,
  }: CleanProviderJobDependencies) {
    this.paymentProvider = paymentProvider;
    this.providerCleanUpRepository = providerCleanUpRepository;
    this.intervalMs = policy.cleanProviderIntervalMs;
  }

  async run(): Promise<void> {
    const provider = this.paymentProvider;
    const repository = this.providerCleanUpRepository;
    const failures: unknown[] = [];
    let after: string | undefined;
    do {
      const batch = await repository.listCleanUps({
        limit: CLEAN_PROVIDER_BATCH_SIZE,
        after,
      });
      for (const { id, provider: owner, customer } of batch) {
        if (owner !== provider.provider) continue;
        try {
          await provider.deleteCustomer({ customer });
          await repository.removeCleanUp({ id });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1)?.id;
    } while (after);
    if (failures.length > 0) throw failures[0];
  }
}
