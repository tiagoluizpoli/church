import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { CountMembersJobDependencies } from '../domain/contracts/application/count-members-job';
import type {
  ChurchCountState,
  MemberCountRepository,
} from '../domain/contracts/infrastructure/member-count.repository';
import {
  isMemberCountDue,
  memberCountMonthOf,
} from '../domain/services/pricing/member-count-month';

/** How many Churches the job reads at a time; a run reads every batch. */
export const MEMBER_COUNT_BATCH_SIZE = 20;

/**
 * Keeps each Church's highest member count of the month, the Member Range's
 * measure (spec #1550, section 6). A departure deletes a `member` row and can
 * never raise the highest, so only a new member makes a Church due again.
 * Safe to run twice: a count is a fresh read and the highest only goes up.
 */
export class CountMembersJob implements TimedJob {
  readonly name = 'billing.count-members';
  readonly intervalMs: number;
  private readonly memberCountRepository: MemberCountRepository;

  constructor({ memberCountRepository, policy }: CountMembersJobDependencies) {
    this.memberCountRepository = memberCountRepository;
    this.intervalMs = policy.memberCountIntervalMs;
  }

  async run(): Promise<void> {
    // Read before counting: a member who joins during the count makes the Church due again.
    const at = now();
    const repository = this.memberCountRepository;
    let after: ChurchCountState | undefined;
    do {
      const batch = await repository.listCountStates({
        limit: MEMBER_COUNT_BATCH_SIZE,
        after: after?.churchId,
      });
      for (const state of batch) {
        if (!isMemberCountDue({ ...state, at })) continue;
        const { churchId, timeZone } = state;
        const count = await repository.countLive({ churchId });
        const month = memberCountMonthOf({ at, timeZone });
        await repository.saveCount({ churchId, month, count, countedAt: at });
      }
      after = batch.at(-1);
    } while (after);
  }
}
