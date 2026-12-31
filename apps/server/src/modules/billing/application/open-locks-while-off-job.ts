import type { TimedJob } from '@lunalabs/timed-work';
import type { OpenLocksWhileOffJobDependencies } from '../domain/contracts/application/open-locks-while-off-job';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/**
 * While billing is off, owing locks nobody (#1912): opens every Lock and drops
 * every waiting Lock and automatic turn-off, through the settle step, for which
 * nothing is overdue then. The server runs it as it starts and as a job while
 * off, for a Church that failed at the start. Each Church has its own
 * transaction; the run then fails with the first error.
 */
export class OpenLocksWhileOffJob implements TimedJob {
  readonly name = 'billing.open-locks-while-off';
  readonly intervalMs: number;
  private readonly churchModuleRepository: OpenLocksWhileOffJobDependencies['churchModuleRepository'];
  private readonly billSettler: OpenLocksWhileOffJobDependencies['billSettler'];
  private readonly unitOfWork: OpenLocksWhileOffJobDependencies['unitOfWork'];
  private readonly batchSize: number;

  constructor({
    churchModuleRepository,
    billSettler,
    unitOfWork,
    policy,
  }: OpenLocksWhileOffJobDependencies) {
    this.churchModuleRepository = churchModuleRepository;
    this.billSettler = billSettler;
    this.unitOfWork = unitOfWork;
    this.intervalMs = policy.applyIntervalMs;
    this.batchSize = policy.applyBatchSize;
  }

  async run(): Promise<void> {
    const failures: unknown[] = [];
    let after: ChurchId | undefined;
    do {
      const batch = await this.churchModuleRepository.listHeldForDebt({
        limit: this.batchSize,
        after,
      });
      for (const churchId of batch) {
        try {
          await this.unitOfWork.run((tx) =>
            this.billSettler.settle({ churchId, tx }),
          );
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }
}
