import { billingProfile, church, identityAudit } from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import type {
  BillingProfileRepository,
  BillingProfileWithCourtesy,
  FindBillingProfileInput,
  SaveBillingProfileInput,
  SavedBillingProfile,
} from '../../domain/contracts/infrastructure/billing-profile.repository';
import {
  courtesyPeriodsColumn,
  courtesyPeriodsFrom,
} from './courtesy-periods.sql';
import type {
  BillingProfileRow,
  DrizzleBillingProfileRepositoryInput,
} from './drizzle-billing-profile.repository.types';
import type {
  BillingAddress,
  BillingProfile,
} from '@/modules/billing/domain/billing-profile';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleBillingProfileRepository
  implements BillingProfileRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillingProfileRepositoryInput) {
    this.db = db;
  }

  async find({
    churchId,
    tx,
  }: FindBillingProfileInput): Promise<SavedBillingProfile | null> {
    // list-order: one Billing Profile per church (primary key)
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(billingProfile)
      .where(eq(billingProfile.churchId, churchId));
    return row ? savedProfileOf(row) : null;
  }

  async findWithCourtesy({
    churchId,
    tx,
  }: FindBillingProfileInput): Promise<BillingProfileWithCourtesy> {
    // list-order: one Church row and at most one Billing Profile (primary keys)
    const [row] = await getClient({ db: this.db, tx })
      .select({
        timeZone: church.timezone,
        periods: courtesyPeriodsColumn(church.id),
        profile: billingProfile,
      })
      .from(church)
      .leftJoin(billingProfile, eq(billingProfile.churchId, church.id))
      .where(eq(church.id, churchId));
    if (!row) throw new Error(`Church ${churchId} not found.`);
    return {
      saved: row.profile ? savedProfileOf(row.profile) : null,
      timeZone: row.timeZone,
      courtesyPeriods: courtesyPeriodsFrom(row.periods),
    };
  }

  async save({
    churchId,
    profile,
    actorId,
    correlationId,
    at,
    tx,
  }: SaveBillingProfileInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const savedAt = toDate({ instant: at });
    const { address, ...payer } = profile;
    const values = { ...payer, ...address, savedAt };
    await db
      .insert(billingProfile)
      .values({ churchId, ...values })
      .onConflictDoUpdate({ target: billingProfile.churchId, set: values });
    // Who saved it and when; the document stays out of the audit.
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      action: 'billing_profile_saved',
      details: null,
      correlationId,
      timestamp: savedAt,
    });
  }
}

/** A stored Billing Profile row as the domain reads it. */
function savedProfileOf(row: BillingProfileRow): SavedBillingProfile {
  const { legalName, document, email, street, number, complement } = row;
  const { bairro: neighborhood, city, cep } = row;
  return {
    profile: {
      legalName,
      documentType: row.documentType as BillingProfile['documentType'],
      document,
      email,
      address: {
        street,
        number,
        complement,
        bairro: neighborhood,
        city,
        uf: row.uf as BillingAddress['uf'],
        cep,
      },
    },
    savedAt: fromDate({ date: row.savedAt }),
  };
}
