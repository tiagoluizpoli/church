import { member } from '@church/db';
import { and, asc, eq } from 'drizzle-orm';
import type {
  BillingAudienceRepository,
  ListBillingContactsInput,
} from '../../domain/contracts/infrastructure/billing-audience.repository';
import type { DrizzleBillingAudienceRepositoryInput } from './drizzle-billing-audience.repository.types';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { holdsChurchRole } from '@/modules/core/infrastructure/repositories/access-conditions';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The Owner holds bills by derivation and Finance by its grant. */
const BILLING_CONTACT_ROLES = ['owner', 'finance'];

export class DrizzleBillingAudienceRepository
  implements BillingAudienceRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillingAudienceRepositoryInput) {
    this.db = db;
  }

  async listBillingContacts({
    churchId,
    tx,
  }: ListBillingContactsInput): Promise<UserId[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ userId: member.userId })
      .from(member)
      .where(
        and(
          eq(member.organizationId, churchId),
          holdsChurchRole({
            userId: member.userId,
            churchId,
            roles: BILLING_CONTACT_ROLES,
          }),
        ),
      )
      .orderBy(asc(member.userId), asc(member.id));
    return rows.map(({ userId }) => UserId.from(userId));
  }
}
