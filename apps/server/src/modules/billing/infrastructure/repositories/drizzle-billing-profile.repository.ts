import { billingProfile, identityAudit } from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import type {
  BillingProfileRepository,
  FindBillingProfileInput,
  SaveBillingProfileInput,
  SavedBillingProfile,
} from '../../domain/contracts/infrastructure/billing-profile.repository';
import type { DrizzleBillingProfileRepositoryInput } from './drizzle-billing-profile.repository.types';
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
    if (!row) return null;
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
