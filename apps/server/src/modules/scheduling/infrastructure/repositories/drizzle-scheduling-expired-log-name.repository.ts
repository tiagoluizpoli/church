import { assignmentAudit } from '@church/db';
import { and, asc, inArray, isNotNull } from 'drizzle-orm';
import type { DrizzleSchedulingExpiredLogNameRepositoryInput } from './drizzle-scheduling-expired-log-name.repository.types';
import type {
  ClearExpiredLogNamesInput,
  ExpiredLogNameRepository,
} from '@/modules/core/domain/contracts/infrastructure/expired-log-name.repository';
import { isYearOld } from '@/modules/core/infrastructure/repositories/log-name';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Scheduling's log that names a deleted account: the Assignment audit. */
export class DrizzleSchedulingExpiredLogNameRepository
  implements ExpiredLogNameRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleSchedulingExpiredLogNameRepositoryInput) {
    this.db = db;
  }

  async clearExpiredNames({
    at,
    limit,
  }: ClearExpiredLogNamesInput): Promise<number> {
    const cleared = await this.db
      .update(assignmentAudit)
      .set({ actorName: null })
      .where(
        inArray(
          assignmentAudit.id,
          this.db
            .select({ id: assignmentAudit.id })
            .from(assignmentAudit)
            .where(
              and(
                isNotNull(assignmentAudit.actorName),
                isYearOld({ timestamp: assignmentAudit.timestamp, at }),
              ),
            )
            .orderBy(asc(assignmentAudit.id))
            .limit(limit),
        ),
      )
      .returning({ id: assignmentAudit.id });
    return cleared.length;
  }
}
