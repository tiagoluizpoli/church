import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  AppliesModuleTurnOffs,
  ApplyModuleTurnOffsJobDependencies,
} from '../domain/contracts/application/apply-module-turn-offs-job';
import type {
  ChurchModuleRepository,
  ChurchTurningOff,
} from '../domain/contracts/infrastructure/church-module.repository';

/**
 * Looks at every Church where a turn-off or a Lock may apply (spec #1552), the
 * one due first before the
 * others, batch after batch: one still held by a running block must not hide
 * those behind it. Each Church has its own transaction and one that fails is
 * passed over. The run then fails with the first error, for Timed work to count
 * and report; the failed ones are looked at again on the next run.
 */
export class ApplyModuleTurnOffsJob implements TimedJob {
  readonly name = 'modules.apply-turn-offs';
  readonly intervalMs: number;
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly churchModuleManager: AppliesModuleTurnOffs;
  private readonly batchSize: number;

  constructor({
    churchModuleRepository,
    churchModuleManager,
    policy,
  }: ApplyModuleTurnOffsJobDependencies) {
    this.churchModuleRepository = churchModuleRepository;
    this.churchModuleManager = churchModuleManager;
    this.intervalMs = policy.applyIntervalMs;
    this.batchSize = policy.applyBatchSize;
  }

  async run(): Promise<void> {
    const at = now();
    const limit = this.batchSize;
    const failures: unknown[] = [];
    let after: ChurchTurningOff | undefined;
    do {
      const batch = await this.churchModuleRepository.listTurningOff({
        at,
        limit,
        after,
      });
      for (const { churchId } of batch) {
        try {
          await this.churchModuleManager.applyTurnOffs({ churchId });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }
}
