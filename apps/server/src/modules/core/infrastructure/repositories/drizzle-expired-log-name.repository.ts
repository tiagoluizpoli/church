import { identityAudit, securityLog } from '@church/db';
import { and, asc, inArray, isNotNull, or } from 'drizzle-orm';
import type {
  ClearExpiredLogNamesInput,
  ExpiredLogNameRepository,
} from '../../domain/contracts/infrastructure/expired-log-name.repository';
import type { DrizzleExpiredLogNameRepositoryInput } from './drizzle-expired-log-name.repository.types';
import { isYearOld } from './log-name';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Core's two logs that name a deleted account: the identity audit and the security log. */
export class DrizzleExpiredLogNameRepository
  implements ExpiredLogNameRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleExpiredLogNameRepositoryInput) {
    this.db = db;
  }

  async clearExpiredNames({
    at,
    limit,
  }: ClearExpiredLogNamesInput): Promise<number> {
    const audits = await this.db
      .update(identityAudit)
      .set({ actorName: null, subjectName: null })
      .where(
        inArray(
          identityAudit.id,
          this.db
            .select({ id: identityAudit.id })
            .from(identityAudit)
            .where(
              and(
                or(
                  isNotNull(identityAudit.actorName),
                  isNotNull(identityAudit.subjectName),
                ),
                isYearOld({ timestamp: identityAudit.timestamp, at }),
              ),
            )
            .orderBy(asc(identityAudit.id))
            .limit(limit),
        ),
      )
      .returning({ id: identityAudit.id });
    const security = await this.db
      .update(securityLog)
      .set({ actorName: null })
      .where(
        inArray(
          securityLog.id,
          this.db
            .select({ id: securityLog.id })
            .from(securityLog)
            .where(
              and(
                isNotNull(securityLog.actorName),
                isYearOld({ timestamp: securityLog.timestamp, at }),
              ),
            )
            .orderBy(asc(securityLog.id))
            .limit(limit),
        ),
      )
      .returning({ id: securityLog.id });
    return Math.max(audits.length, security.length);
  }
}
