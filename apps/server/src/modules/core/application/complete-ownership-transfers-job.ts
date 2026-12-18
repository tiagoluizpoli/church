import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  CompleteOwnershipTransfersJobDependencies,
  CompletesOwnershipTransfers,
} from '../domain/contracts/application/complete-ownership-transfers-job';
import type { OwnershipTransferRepository } from '../domain/contracts/infrastructure/ownership-transfer.repository';

/**
 * Completes every due Ownership Transfer, longest due first, batch after batch.
 * Each has its own transaction and one that fails is passed over, so it never
 * holds up another Church's. The run then fails with the first error, for Timed
 * work to count and report; the failed ones are due again on the next run.
 */
export class CompleteOwnershipTransfersJob implements TimedJob {
  readonly name = 'ownership.complete-transfers';
  readonly intervalMs: number;
  private readonly ownershipTransferRepository: OwnershipTransferRepository;
  private readonly ownershipTransferManager: CompletesOwnershipTransfers;
  private readonly batchSize: number;

  constructor({
    ownershipTransferRepository,
    ownershipTransferManager,
    policy,
  }: CompleteOwnershipTransfersJobDependencies) {
    this.ownershipTransferRepository = ownershipTransferRepository;
    this.ownershipTransferManager = ownershipTransferManager;
    this.intervalMs = policy.completionIntervalMs;
    this.batchSize = policy.completionBatchSize;
  }

  async run(): Promise<void> {
    const dueAt = now();
    const limit = this.batchSize;
    const failures: unknown[] = [];
    let afterId: string | undefined;
    do {
      const batch = await this.ownershipTransferRepository.findDue({
        dueAt,
        limit,
        afterId,
      });
      for (const transfer of batch) {
        try {
          await this.ownershipTransferManager.complete(transfer);
        } catch (error) {
          failures.push(error);
        }
      }
      afterId = batch.at(-1)?.id;
    } while (afterId);
    if (failures.length > 0) throw failures[0];
  }
}
