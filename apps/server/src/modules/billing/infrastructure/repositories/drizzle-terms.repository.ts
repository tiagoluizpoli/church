import {
  identityAudit,
  termsAcceptance,
  termsNotice,
  termsVersion,
} from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, between, desc, eq, gt, lt, lte } from 'drizzle-orm';
import type {
  AnnouncedTermsVersion,
  FindTermsInEffectInput,
  IsTermsAcceptedInput,
  ListTermsTakingEffectInput,
  MarkTermsNoticeSentInput,
  SaveTermsAcceptanceInput,
  SaveTermsVersionInput,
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

  async saveVersion({
    version,
    announcedAt,
    effectiveFrom,
    tx,
  }: SaveTermsVersionInput): Promise<boolean> {
    const saved = await getClient({ db: this.db, tx })
      .insert(termsVersion)
      .values({
        version,
        announcedAt: toDate({ instant: announcedAt }),
        effectiveFrom: toDate({ instant: effectiveFrom }),
      })
      .onConflictDoNothing()
      .returning({ version: termsVersion.version });
    return saved.length > 0;
  }

  async findAnnounced({
    at,
    tx,
  }: FindTermsInEffectInput): Promise<AnnouncedTermsVersion | null> {
    // list-order: the version, the primary key, breaks a tie of effective-from
    const [row] = await getClient({ db: this.db, tx })
      .select({
        version: termsVersion.version,
        effectiveFrom: termsVersion.effectiveFrom,
      })
      .from(termsVersion)
      .where(gt(termsVersion.effectiveFrom, toDate({ instant: at })))
      .orderBy(asc(termsVersion.effectiveFrom), asc(termsVersion.version))
      .limit(1);
    return row
      ? {
          version: row.version,
          effectiveFrom: fromDate({ date: row.effectiveFrom }),
        }
      : null;
  }

  async listTakingEffect({
    from,
    to,
  }: ListTermsTakingEffectInput): Promise<AnnouncedTermsVersion[]> {
    // list-order: the version, the primary key, breaks a tie of effective-from
    const rows = await this.db
      .select({
        version: termsVersion.version,
        effectiveFrom: termsVersion.effectiveFrom,
      })
      .from(termsVersion)
      .where(
        and(
          between(
            termsVersion.effectiveFrom,
            toDate({ instant: from }),
            toDate({ instant: to }),
          ),
          // Only a version announced ahead: one effective at once was never announced.
          lt(termsVersion.announcedAt, termsVersion.effectiveFrom),
        ),
      )
      .orderBy(asc(termsVersion.effectiveFrom), asc(termsVersion.version));
    return rows.map(({ version, effectiveFrom }) => ({
      version,
      effectiveFrom: fromDate({ date: effectiveFrom }),
    }));
  }

  async markNoticeSent({
    churchId,
    version,
    at,
    tx,
  }: MarkTermsNoticeSentInput): Promise<boolean> {
    const saved = await getClient({ db: this.db, tx })
      .insert(termsNotice)
      .values({ churchId, version, sentAt: toDate({ instant: at }) })
      .onConflictDoNothing()
      .returning({ version: termsNotice.version });
    return saved.length > 0;
  }
}
