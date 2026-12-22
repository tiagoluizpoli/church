import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { IBillIssuer } from '../domain/contracts/application/bill-issuer';
import type { IssueBillsJobDependencies } from '../domain/contracts/application/issue-bills-job';
import type { BillRepository } from '../domain/contracts/infrastructure/bill.repository';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many Churches the job reads at a time; a run reads every batch. */
export const ISSUE_BILLS_BATCH_SIZE = 20;

/**
 * Settles each Church that reached the 1st in its own time zone and has no
 * Billed-month row for that month, through the issue-first question's own
 * issuing step (spec #1551, section 4). Safe to run twice: each Church is
 * settled under its lock, once. A run reads every batch, because a Church
 * whose price is missing stays due and must not hide those behind it; each
 * Church has its own transaction, and the run then fails with the first
 * error, so Timed work reports a failure that keeps coming back.
 */
export class IssueBillsJob implements TimedJob {
  readonly name = 'billing.issue-bills';
  readonly intervalMs: number;
  private readonly billRepository: Pick<BillRepository, 'listChurchesToBill'>;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'lockChurch'
  >;
  private readonly billIssuer: IBillIssuer;
  private readonly unitOfWork: UnitOfWork;
  private readonly issuesBills: boolean;

  constructor({
    billRepository,
    churchAccessRepository,
    billIssuer,
    unitOfWork,
    issuesBills,
    policy,
  }: IssueBillsJobDependencies) {
    this.billRepository = billRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.billIssuer = billIssuer;
    this.unitOfWork = unitOfWork;
    this.issuesBills = issuesBills;
    this.intervalMs = policy.issueBillsIntervalMs;
  }

  async run(): Promise<void> {
    if (!this.issuesBills) return;
    const at = now();
    const failures: unknown[] = [];
    let after: ChurchId | undefined;
    do {
      const batch = await this.billRepository.listChurchesToBill({
        at,
        limit: ISSUE_BILLS_BATCH_SIZE,
        after,
      });
      for (const churchId of batch) {
        try {
          const outcome = await this.unitOfWork.run(async (tx) => {
            await this.churchAccessRepository.lockChurch({ churchId, tx });
            return this.billIssuer.issueMissing({ churchId, at, tx });
          });
          if (outcome.kind === 'price-missing') failures.push(outcome.error);
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }
}
