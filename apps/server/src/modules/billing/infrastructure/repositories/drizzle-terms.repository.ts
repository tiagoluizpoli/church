import { identityAudit, termsAcceptance, termsVersion } from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, desc, eq, lte } from 'drizzle-orm';
import type {
  FindTermsInEffectInput,
  IsTermsAcceptedInput,
  SaveTermsAcceptanceInput,
  TermsRepository,
} from '../../domain/contracts/infrastructure/terms.repository';
import type { DrizzleTermsRepositoryInput } from './drizzle-terms.repository.types';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleTermsRepository implements TermsRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleTermsRepositoryInput) {
    this.db = db;
  }

  async findVersionInEffect({
    at,
    tx,
  }: FindTermsInEffectInput): Promise<string | null> {
    // list-order: the version, the primary key, breaks a tie of effective-from
    const [row] = await getClient({ db: this.db, tx })
      .select({ version: termsVersion.version })
      .from(termsVersion)
      .where(lte(termsVersion.effectiveFrom, toDate({ instant: at })))
      .orderBy(desc(termsVersion.effectiveFrom), desc(termsVersion.version))
      .limit(1);
    return row?.version ?? null;
  }

  async isAccepted({
    churchId,
    version,
    tx,
  }: IsTermsAcceptedInput): Promise<boolean> {
    // list-order: one acceptance by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select({ version: termsAcceptance.version })
      .from(termsAcceptance)
      .where(
        and(
          eq(termsAcceptance.churchId, churchId),
          eq(termsAcceptance.version, version),
        ),
      );
    return row !== undefined;
  }

  async saveAcceptance({
    churchId,
    version,
    actorId,
    correlationId,
    at,
    tx,
  }: SaveTermsAcceptanceInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const timestamp = toDate({ instant: at });
    const saved = await db
      .insert(termsAcceptance)
      .values({
        churchId,
        version,
        acceptedById: actorId,
        acceptedAt: timestamp,
      })
      .onConflictDoNothing()
      .returning({ version: termsAcceptance.version });
    if (saved.length === 0) return;
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      action: 'terms_accepted',
      details: { version },
      correlationId,
      timestamp,
    });
  }
}
