import { timedJob } from '@church/db';
import type {
  ClaimTimedJobInput,
  FindTimedJobsInput,
  RecordTimedJobFailureInput,
  RecordTimedJobSuccessInput,
  TimedJobClaim,
  TimedJobRepository,
  TimedJobState,
} from '@lunalabs/timed-work';
import { and, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { DrizzleTimedJobRepositoryInput } from './drizzle-timed-job.repository.types';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Timed work's rows: platform maintenance, with no Church. */
export class DrizzleTimedJobRepository implements TimedJobRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleTimedJobRepositoryInput) {
    this.db = db;
  }

  async findByNames({ names }: FindTimedJobsInput): Promise<TimedJobState[]> {
    if (names.length === 0) return [];
    // list-order: rows read into a Map by name; the runner orders by due time
    return this.db.select().from(timedJob).where(inArray(timedJob.name, names));
  }

  async claim({
    name,
    now,
    successBefore,
    staleBefore,
    lostRunError,
  }: ClaimTimedJobInput): Promise<TimedJobClaim | null> {
    const lostRun = lte(timedJob.claimedAt, staleBefore);
    const [claimed] = await this.db
      .insert(timedJob)
      .values({ name, claimedAt: now })
      .onConflictDoUpdate({
        target: timedJob.name,
        set: {
          claimedAt: now,
          attempts: sql`case when ${lostRun} then ${timedJob.attempts} + 1 else ${timedJob.attempts} end`,
          lastError: sql`case when ${lostRun} then ${lostRunError} else ${timedJob.lastError} end`,
          // Nothing waits for a retry while the job runs.
          retryAt: sql`case when ${lostRun} then null else ${timedJob.retryAt} end`,
        },
        // Checked against the row as committed, so two claims never both win.
        setWhere: or(
          lostRun,
          and(
            isNull(timedJob.claimedAt),
            or(
              lte(timedJob.retryAt, now),
              and(
                isNull(timedJob.retryAt),
                or(
                  isNull(timedJob.lastSuccessAt),
                  lte(timedJob.lastSuccessAt, successBefore),
                ),
              ),
            ),
          ),
        ),
      })
      .returning({
        claimedAt: timedJob.claimedAt,
        attempts: timedJob.attempts,
        retryAt: timedJob.retryAt,
      });
    if (!claimed?.claimedAt) return null;
    return {
      claimedAt: claimed.claimedAt,
      attempts: claimed.attempts,
      // Every ordinary failure writes a retry time and a success zeroes the
      // count, so only a claim that took a lost run returns failures and none.
      lostRun: claimed.attempts > 0 && claimed.retryAt === null,
    };
  }

  async recordSuccess({
    name,
    claimedAt,
    at,
  }: RecordTimedJobSuccessInput): Promise<void> {
    await this.db
      .update(timedJob)
      .set({
        lastSuccessAt: at,
        retryAt: null,
        claimedAt: null,
        attempts: 0,
        lastError: null,
      })
      .where(and(eq(timedJob.name, name), eq(timedJob.claimedAt, claimedAt)));
  }

  async recordFailure({
    name,
    claimedAt,
    attempts,
    retryAt,
    lastError,
  }: RecordTimedJobFailureInput): Promise<boolean> {
    const written = await this.db
      .update(timedJob)
      .set({ retryAt, claimedAt: null, attempts, lastError })
      .where(and(eq(timedJob.name, name), eq(timedJob.claimedAt, claimedAt)))
      .returning({ name: timedJob.name });
    return written.length > 0;
  }
}
